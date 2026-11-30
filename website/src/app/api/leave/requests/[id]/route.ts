import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit, requireAuth } from "@/lib/auth";
import { formatDate } from "@/lib/constants";
import { realtimeBus } from "@/lib/realtime";

const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

const REQUEST_INCLUDE = {
  employee: {
    select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
  },
  leaveType: { select: { id: true, name: true, color: true, nameMy: true } },
  reviewedBy: { select: { id: true, name: true } },
} as const;

const actionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "CANCEL"], { message: "Invalid action" }),
  reviewNote: z.string().trim().max(500, "Review note is too long").optional(),
});

function fmtDays(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

type RouteParams = { params: Promise<{ id: string }> };

// PUT /api/leave/requests/[id] — APPROVE / REJECT (reviewers) or CANCEL (owner).
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { action, reviewNote } = parsed.data;

  const request = await db.leaveRequest.findUnique({
    where: { id },
    include: {
      leaveType: true,
      employee: { select: { id: true, firstName: true, lastName: true, user: { select: { id: true } } } },
    },
  });
  if (!request) {
    return NextResponse.json({ error: "Leave request not found" }, { status: 404 });
  }

  const employeeName = `${request.employee.firstName} ${request.employee.lastName}`.trim();

  // ── APPROVE / REJECT ────────────────────────────────────────────────
  if (action === "APPROVE" || action === "REJECT") {
    if (!REVIEW_ROLES.includes(session.role)) {
      return NextResponse.json(
        { error: "You are not allowed to review leave requests" },
        { status: 403 }
      );
    }
    if (request.status !== "PENDING") {
      return NextResponse.json(
        { error: `Only pending requests can be ${action === "APPROVE" ? "approved" : "rejected"}` },
        { status: 400 }
      );
    }

    const nextStatus = action === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = await db.$transaction(async (tx) => {
      const row = await tx.leaveRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          reviewedById: session.userId,
          reviewedAt: new Date(),
          reviewNote: reviewNote ?? null,
        },
        include: REQUEST_INCLUDE,
      });

      if (action === "APPROVE") {
        // Deduct from the balance for the request's start year, creating it
        // on the fly (entitled = type default) if it was never provisioned.
        const year = request.startDate.getUTCFullYear();
        await tx.leaveBalance.upsert({
          where: {
            employeeId_leaveTypeId_year: {
              employeeId: request.employeeId,
              leaveTypeId: request.leaveTypeId,
              year,
            },
          },
          create: {
            employeeId: request.employeeId,
            leaveTypeId: request.leaveTypeId,
            year,
            entitledDays: request.leaveType.defaultDays,
            usedDays: request.days,
          },
          update: { usedDays: { increment: request.days } },
        });
      }

      return row;
    });

    // Notify the requester (if they have a user account).
    try {
      if (request.employee.user) {
        const notifTitle = action === "APPROVE" ? "Leave approved" : "Leave rejected";
        const notifBody = `Your ${request.leaveType.name} request (${fmtDays(request.days)}d, ${formatDate(
          request.startDate
        )} → ${formatDate(request.endDate)}) was ${nextStatus.toLowerCase()}.${
          reviewNote ? ` Note: ${reviewNote}` : ""
        }`;
        const notifType = action === "APPROVE" ? "SUCCESS" : "WARNING";
        await db.notification.create({
          data: {
            userId: request.employee.user.id,
            title: notifTitle,
            body: notifBody,
            type: notifType,
            link: "/dashboard/leave",
          },
        });
        realtimeBus.emit({
          userIds: [request.employee.user.id],
          payload: {
            type: "notification",
            action: "CREATED",
            id,
            title: notifTitle,
            body: notifBody,
            link: "/dashboard/leave",
            category: "LEAVE_REQUEST",
            notificationType: notifType,
          },
        });
      }
    } catch (e) {
      console.error("leave review notification failed", e);
    }

    realtimeBus.emit({
      userIds: [request.employee.user?.id, session.userId],
      reviewerBroadcast: true,
      payload: {
        type: "leave_request",
        action: nextStatus,
        id,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action,
      entity: "LeaveRequest",
      entityId: id,
      detail: `${action === "APPROVE" ? "Approved" : "Rejected"} ${employeeName}'s ${request.leaveType.name} request (${fmtDays(request.days)}d)${reviewNote ? ` — note: ${reviewNote}` : ""}`,
    });

    return NextResponse.json({ request: updated });
  }

  // ── CANCEL (owner only, while PENDING) ──────────────────────────────
  if (!session.employeeId || request.employeeId !== session.employeeId) {
    return NextResponse.json(
      { error: "Only the requester can cancel this leave request" },
      { status: 403 }
    );
  }
  if (request.status !== "PENDING") {
    return NextResponse.json(
      { error: "Only pending requests can be cancelled" },
      { status: 400 }
    );
  }

  const updated = await db.leaveRequest.update({
    where: { id },
    data: { status: "CANCELLED" },
    include: REQUEST_INCLUDE,
  });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "CANCEL",
    entity: "LeaveRequest",
    entityId: id,
    detail: `${employeeName} cancelled own ${request.leaveType.name} request (${fmtDays(request.days)}d)`,
  });

  realtimeBus.emit({
    userIds: [request.employee.user?.id, session.userId],
    reviewerBroadcast: true,
    payload: {
      type: "leave_request",
      action: "CANCELLED",
      id,
    },
  });

  return NextResponse.json({ request: updated });
}
