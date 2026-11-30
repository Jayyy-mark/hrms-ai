import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit, requireAuth } from "@/lib/auth";
import { canManage, employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";
import { LEAVE_STATUSES } from "@/lib/constants";
import { realtimeBus } from "@/lib/realtime";

const MS_PER_DAY = 86_400_000;
const MAX_SPAN_DAYS = 3660; // ~10 years safety cap for the duration loop

const REQUEST_INCLUDE = {
  employee: {
    select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
  },
  leaveType: { select: { id: true, name: true, color: true, nameMy: true } },
  reviewedBy: { select: { id: true, name: true } },
} as const;

const createRequestSchema = z.object({
  leaveTypeId: z.string().min(1, "Leave type is required"),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  reason: z
    .string()
    .trim()
    .min(5, "Reason must be at least 5 characters")
    .max(500, "Reason is too long"),
});

/** Parses "YYYY-MM-DD" as UTC midnight; falls back to raw ISO parsing. */
function parseDate(value: string): Date | null {
  const normalized = value.length === 10 ? `${value}T00:00:00.000Z` : value;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Inclusive Mon–Fri day count (holidays table intentionally ignored). */
function countBusinessDays(start: Date, end: Date): number {
  let cursor = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  let count = 0;
  while (cursor <= last) {
    const dow = new Date(cursor).getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
    cursor += MS_PER_DAY;
  }
  return count;
}

function fmtDays(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

// GET /api/leave/requests — paginated list with RBAC + 3-tier scoping.
export async function GET(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "leave", "view");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const status = sp.get("status");
  const employeeIdParam = sp.get("employeeId");
  const mineOnly = sp.get("mine") === "1" || sp.get("mine") === "true";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 10));
  const canSeeTeam = (ctx.tier !== "DEPARTMENT" || canManage(ctx, "leave") || ctx.role === "MANAGER") && !mineOnly;

  const where: Record<string, unknown> = {};
  if (!canSeeTeam) {
    if (!ctx.employeeId) {
      return NextResponse.json({ requests: [], total: 0, page, pageSize });
    }
    where.employeeId = ctx.employeeId;
  } else {
    Object.assign(where, employeeRelationScopeWhere(scope));
    if (employeeIdParam) where.employeeId = employeeIdParam;
  }
  if (status && (LEAVE_STATUSES as readonly string[]).includes(status)) {
    where.status = status;
  }

  const [requests, total] = await Promise.all([
    db.leaveRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.leaveRequest.count({ where }),
  ]);

  return NextResponse.json({ requests, total, page, pageSize });
}

// POST /api/leave/requests — submit a new PENDING request (any authed employee).
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!session.employeeId) {
    return NextResponse.json(
      { error: "No employee profile linked to your account" },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { leaveTypeId, reason } = parsed.data;
  const start = parseDate(parsed.data.startDate);
  const end = parseDate(parsed.data.endDate);
  if (!start || !end) {
    return NextResponse.json({ error: "Invalid start or end date" }, { status: 400 });
  }
  if (end.getTime() < start.getTime()) {
    return NextResponse.json(
      { error: "End date must be on or after start date" },
      { status: 400 }
    );
  }
  if ((end.getTime() - start.getTime()) / MS_PER_DAY + 1 > MAX_SPAN_DAYS) {
    return NextResponse.json({ error: "Leave period is too long" }, { status: 400 });
  }

  const leaveType = await db.leaveType.findUnique({ where: { id: leaveTypeId } });
  if (!leaveType || !leaveType.isActive) {
    return NextResponse.json(
      { error: "Selected leave type is not available" },
      { status: 400 }
    );
  }

  // Duration excludes Saturdays/Sundays; holidays are ignored per spec.
  const days = countBusinessDays(start, end);
  if (days <= 0) {
    return NextResponse.json(
      { error: "Selected range contains no business days" },
      { status: 400 }
    );
  }

  // Load (or lazily provision) the balance for the start-date year.
  const year = start.getUTCFullYear();
  let balance = await db.leaveBalance.findUnique({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: session.employeeId,
        leaveTypeId,
        year,
      },
    },
  });
  if (!balance) {
    balance = await db.leaveBalance.create({
      data: {
        employeeId: session.employeeId,
        leaveTypeId,
        year,
        entitledDays: leaveType.defaultDays,
        usedDays: 0,
      },
    });
  }

  // Prevent overlapping PENDING or APPROVED leave requests for the same employee.
  const overlapping = await db.leaveRequest.findFirst({
    where: {
      employeeId: session.employeeId,
      status: { in: ["PENDING", "APPROVED"] },
      startDate: { lte: end },
      endDate: { gte: start },
    },
    select: { id: true, startDate: true, endDate: true, status: true },
  });
  if (overlapping) {
    return NextResponse.json(
      {
        error: `Overlaps with an existing ${overlapping.status.toLowerCase()} leave request (${overlapping.startDate
          .toISOString()
          .slice(0, 10)} → ${overlapping.endDate.toISOString().slice(0, 10)})`,
      },
      { status: 400 }
    );
  }

  // Account for already-PENDING days so an employee cannot over-book balance before approval.
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1));
  const pendingAgg = await db.leaveRequest.aggregate({
    _sum: { days: true },
    where: {
      employeeId: session.employeeId,
      leaveTypeId,
      status: "PENDING",
      startDate: { gte: yearStart, lt: yearEnd },
    },
  });
  const pendingDays = pendingAgg._sum.days ?? 0;

  const remaining = Math.max(0, balance.entitledDays - balance.usedDays - pendingDays);
  if (days > remaining) {
    return NextResponse.json(
      { error: `Insufficient balance: ${fmtDays(remaining)} days available (${fmtDays(pendingDays)} pending)` },
      { status: 400 }
    );
  }

  const employee = await db.employee.findUnique({
    where: { id: session.employeeId },
    select: {
      firstName: true,
      lastName: true,
      departmentId: true,
      department: { select: { companyId: true } },
    },
  });
  const employeeName = employee ? `${employee.firstName} ${employee.lastName}`.trim() : "An employee";
  const employeeCompanyId = employee?.department?.companyId ?? null;

  const request = await db.leaveRequest.create({
    data: {
      employeeId: session.employeeId,
      leaveTypeId,
      startDate: start,
      endDate: end,
      days,
      reason,
      status: "PENDING",
    },
    include: REQUEST_INCLUDE,
  });

  // Notify SUPER_ADMIN + company-scoped ADMIN / HR approvers only (prevents cross-company leaks).
  try {
    const approvers = await db.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: "SUPER_ADMIN" },
          ...(employeeCompanyId
            ? [
                {
                  role: { in: ["ADMIN", "HR"] },
                  employee: { department: { companyId: employeeCompanyId } },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
    });
    if (approvers.length > 0) {
      const notifTitle = "New leave request";
      const notifBody = `${employeeName} requested ${fmtDays(days)}d ${leaveType.name}`;
      await db.notification.createMany({
        data: approvers.map((u) => ({
          userId: u.id,
          title: notifTitle,
          body: notifBody,
          type: "INFO",
          link: "/dashboard/leave",
        })),
      });
      realtimeBus.emit({
        userIds: approvers.map((u) => u.id),
        companyId: employeeCompanyId,
        payload: {
          type: "notification",
          action: "CREATED",
          id: request.id,
          title: notifTitle,
          body: notifBody,
          link: "/dashboard/leave",
          category: "LEAVE_REQUEST",
          notificationType: "INFO",
        },
      });
    }
  } catch (e) {
    console.error("leave request notification failed", e);
  }

  realtimeBus.emit({
    userIds: [session.userId],
    reviewerBroadcast: true,
    companyId: employeeCompanyId,
    departmentId: employee?.departmentId ?? null,
    payload: {
      type: "leave_request",
      action: "CREATED",
      id: request.id,
    },
  });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "CREATE",
    entity: "LeaveRequest",
    entityId: request.id,
    detail: `${employeeName} requested ${fmtDays(days)}d ${leaveType.name} (${start.toISOString().slice(0, 10)} → ${end.toISOString().slice(0, 10)})`,
  });

  return NextResponse.json({ request }, { status: 201 });
}
