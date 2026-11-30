// Asset & Vehicle Request action API — APPROVE (with asset assignment), REJECT, CANCEL, RETURN
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { getAccessContext, canUpdate } from "@/lib/guard";
import { formatDate } from "@/lib/constants";
import { realtimeBus } from "@/lib/realtime";

const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

const REQUEST_INCLUDE = {
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      fullNameMy: true,
      department: { select: { name: true, nameMy: true } },
    },
  },
  assignedAsset: {
    select: {
      id: true,
      assetTag: true,
      name: true,
      category: true,
      subCategory: true,
      serialNo: true,
      status: true,
    },
  },
  driver: {
    select: {
      id: true,
      name: true,
      nameMy: true,
      phone: true,
      licenseNo: true,
      status: true,
    },
  },
  reviewedBy: {
    select: { id: true, name: true },
  },
} as const;

const actionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "CANCEL", "RETURN"], { message: "Invalid action" }),
  assignedAssetId: z.string().trim().optional(),
  driverId: z.string().trim().optional().nullable(),
  reviewNote: z.string().trim().max(500, "Review note is too long").optional(),
});

type RouteParams = { params: Promise<{ id: string }> };

// PUT /api/asset-requests/:id
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const { action, assignedAssetId, driverId, reviewNote } = parsed.data;
  const canReview = REVIEW_ROLES.includes(ctx.role) || canUpdate(ctx, "assetRequests");

  const existing = await db.assetRequest.findUnique({
    where: { id },
    include: {
      employee: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          user: { select: { id: true } },
        },
      },
      assignedAsset: {
        select: { id: true, assetTag: true, name: true },
      },
    },
  });

  if (!existing) {
    return NextResponse.json({ error: "Asset request not found" }, { status: 404 });
  }

  const empName = `${existing.employee.firstName} ${existing.employee.lastName}`.trim();

  // ── APPROVE ─────────────────────────────────────────────────────────
  if (action === "APPROVE") {
    if (!canReview) {
      return NextResponse.json(
        { error: "You are not allowed to approve asset requests" },
        { status: 403 }
      );
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only pending requests can be approved" },
        { status: 400 }
      );
    }
    if (!assignedAssetId) {
      return NextResponse.json(
        { error: "Please select an available vehicle or asset to assign" },
        { status: 400 }
      );
    }

    const asset = await db.asset.findUnique({
      where: { id: assignedAssetId },
      select: { id: true, assetTag: true, name: true, status: true, condition: true },
    });
    if (!asset) {
      return NextResponse.json({ error: "Selected asset not found" }, { status: 404 });
    }
    if (asset.status !== "AVAILABLE") {
      return NextResponse.json(
        { error: `${asset.name} (${asset.assetTag}) is not currently available` },
        { status: 400 }
      );
    }

    let driverRecord: { id: string; name: string; phone: string } | null = null;
    if (driverId) {
      driverRecord = await db.driver.findFirst({
        where: { id: driverId, isActive: true },
        select: { id: true, name: true, phone: true },
      });
      if (!driverRecord) {
        return NextResponse.json({ error: "Selected driver not found" }, { status: 404 });
      }
    }

    const updated = await db.$transaction(async (tx) => {
      const row = await tx.assetRequest.update({
        where: { id },
        data: {
          status: "APPROVED",
          assignedAssetId: asset.id,
          driverId: driverRecord ? driverRecord.id : null,
          reviewedById: ctx.session.userId,
          reviewedAt: new Date(),
          reviewNote: reviewNote || null,
        },
        include: REQUEST_INCLUDE,
      });

      await tx.asset.update({
        where: { id: asset.id },
        data: { status: "ASSIGNED" },
      });

      if (driverRecord) {
        await tx.driver.update({
          where: { id: driverRecord.id },
          data: { status: "ON_TRIP" },
        });
      }

      await tx.assetAssignment.create({
        data: {
          assetId: asset.id,
          employeeId: existing.employeeId,
          conditionOut: asset.condition,
          note: `${existing.requestNo}: ${existing.purpose}`,
          actorId: ctx.session.userId,
        },
      });

      return row;
    });

    try {
      if (existing.employee.user) {
        const notifTitle = `Asset request approved (${existing.requestNo})`;
        const driverPart = driverRecord ? ` Driver: ${driverRecord.name} (${driverRecord.phone}).` : "";
        const notifBody = `Your request for ${formatDate(existing.requestDate)} was approved. Assigned: ${asset.name} (${asset.assetTag}).${driverPart}${
          reviewNote ? ` Note: ${reviewNote}` : ""
        }`;
        await db.notification.create({
          data: {
            userId: existing.employee.user.id,
            title: notifTitle,
            body: notifBody,
            type: "SUCCESS",
            link: "/dashboard/asset-requests",
          },
        });
        realtimeBus.emit({
          userIds: [existing.employee.user.id],
          payload: {
            type: "notification",
            action: "CREATED",
            id,
            title: notifTitle,
            body: notifBody,
            link: "/dashboard/asset-requests",
            category: "ASSET_REQUEST",
            notificationType: "SUCCESS",
          },
        });
      }
    } catch (e) {
      console.error("asset request approve notification failed", e);
    }

    realtimeBus.emit({
      userIds: [existing.employee.user?.id, ctx.session.userId],
      reviewerBroadcast: true,
      payload: {
        type: "asset_request",
        action: "APPROVED",
        id,
      },
    });

    await logAudit({
      userId: ctx.session.userId,
      userName: ctx.session.name,
      action: "APPROVE",
      entity: "AssetRequest",
      entityId: id,
      detail: `Approved ${existing.requestNo} for ${empName} with ${asset.assetTag} "${asset.name}"`,
    });

    return NextResponse.json({ request: updated });
  }

  // ── REJECT ──────────────────────────────────────────────────────────
  if (action === "REJECT") {
    if (!canReview) {
      return NextResponse.json(
        { error: "You are not allowed to reject asset requests" },
        { status: 403 }
      );
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only pending requests can be rejected" },
        { status: 400 }
      );
    }

    const updated = await db.assetRequest.update({
      where: { id },
      data: {
        status: "REJECTED",
        reviewedById: ctx.session.userId,
        reviewedAt: new Date(),
        reviewNote: reviewNote || null,
      },
      include: REQUEST_INCLUDE,
    });

    try {
      if (existing.employee.user) {
        const notifTitle = `Asset request rejected (${existing.requestNo})`;
        const notifBody = `Your request for ${formatDate(existing.requestDate)} was rejected.${
          reviewNote ? ` Reason: ${reviewNote}` : ""
        }`;
        await db.notification.create({
          data: {
            userId: existing.employee.user.id,
            title: notifTitle,
            body: notifBody,
            type: "WARNING",
            link: "/dashboard/asset-requests",
          },
        });
        realtimeBus.emit({
          userIds: [existing.employee.user.id],
          payload: {
            type: "notification",
            action: "CREATED",
            id,
            title: notifTitle,
            body: notifBody,
            link: "/dashboard/asset-requests",
            category: "ASSET_REQUEST",
            notificationType: "WARNING",
          },
        });
      }
    } catch (e) {
      console.error("asset request reject notification failed", e);
    }

    realtimeBus.emit({
      userIds: [existing.employee.user?.id, ctx.session.userId],
      reviewerBroadcast: true,
      payload: {
        type: "asset_request",
        action: "REJECTED",
        id,
      },
    });

    await logAudit({
      userId: ctx.session.userId,
      userName: ctx.session.name,
      action: "REJECT",
      entity: "AssetRequest",
      entityId: id,
      detail: `Rejected ${existing.requestNo} for ${empName}${reviewNote ? ` — ${reviewNote}` : ""}`,
    });

    return NextResponse.json({ request: updated });
  }

  // ── CANCEL (owner only, while PENDING) ──────────────────────────────
  if (action === "CANCEL") {
    if (!ctx.session.employeeId || existing.employeeId !== ctx.session.employeeId) {
      return NextResponse.json(
        { error: "Only the requester can cancel this request" },
        { status: 403 }
      );
    }
    if (existing.status !== "PENDING") {
      return NextResponse.json(
        { error: "Only pending requests can be cancelled" },
        { status: 400 }
      );
    }

    const updated = await db.assetRequest.update({
      where: { id },
      data: { status: "CANCELLED" },
      include: REQUEST_INCLUDE,
    });

    await logAudit({
      userId: ctx.session.userId,
      userName: ctx.session.name,
      action: "CANCEL",
      entity: "AssetRequest",
      entityId: id,
      detail: `Cancelled ${existing.requestNo}`,
    });

    realtimeBus.emit({
      userIds: [existing.employee.user?.id, ctx.session.userId],
      reviewerBroadcast: true,
      payload: {
        type: "asset_request",
        action: "CANCELLED",
        id,
      },
    });

    return NextResponse.json({ request: updated });
  }

  // ── RETURN (reviewer or owner, while APPROVED) ──────────────────────
  const isOwner = !!ctx.session.employeeId && existing.employeeId === ctx.session.employeeId;
  if (!canReview && !isOwner) {
    return NextResponse.json(
      { error: "You are not allowed to mark this asset as returned" },
      { status: 403 }
    );
  }
  if (existing.status !== "APPROVED") {
    return NextResponse.json(
      { error: "Only approved requests can be marked as returned" },
      { status: 400 }
    );
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.assetRequest.update({
      where: { id },
      data: {
        status: "RETURNED",
        returnedAt: now,
      },
      include: REQUEST_INCLUDE,
    });

    if (existing.assignedAssetId) {
      await tx.asset.update({
        where: { id: existing.assignedAssetId },
        data: { status: "AVAILABLE" },
      });
      await tx.assetAssignment.updateMany({
        where: {
          assetId: existing.assignedAssetId,
          employeeId: existing.employeeId,
          returnedAt: null,
        },
        data: { returnedAt: now },
      });
    }

    if (existing.driverId) {
      await tx.driver.update({
        where: { id: existing.driverId },
        data: { status: "AVAILABLE" },
      });
    }

    return row;
  });

  await logAudit({
    userId: ctx.session.userId,
    userName: ctx.session.name,
    action: "RETURN",
    entity: "AssetRequest",
    entityId: id,
    detail: `Marked ${existing.requestNo} returned${
      existing.assignedAsset ? ` (${existing.assignedAsset.assetTag})` : ""
    }`,
  });

  realtimeBus.emit({
    userIds: [existing.employee.user?.id, ctx.session.userId],
    reviewerBroadcast: true,
    payload: {
      type: "asset_request",
      action: "RETURNED",
      id,
    },
  });

  return NextResponse.json({ request: updated });
}

