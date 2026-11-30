import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { realtimeBus } from "@/lib/realtime";

type RouteParams = { params: Promise<{ id: string }> };

const ASSET_REQ_INCLUDE = {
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
      condition: true,
    },
  },
  driver: {
    select: {
      id: true,
      name: true,
      nameMy: true,
      phone: true,
      licenseNo: true,
    },
  },
  reviewedBy: { select: { id: true, name: true, email: true } },
} as const;

const LEAVE_REQ_INCLUDE = {
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      fullNameMy: true,
    },
  },
  leaveType: { select: { id: true, name: true, nameMy: true, color: true } },
  reviewedBy: { select: { id: true, name: true, email: true } },
} as const;

type ResolvedAssetRequest = Prisma.AssetRequestGetPayload<{ include: typeof ASSET_REQ_INCLUDE }>;
type ResolvedLeaveRequest = Prisma.LeaveRequestGetPayload<{ include: typeof LEAVE_REQ_INCLUDE }>;

// GET /api/notifications/[id] — fetch single notification + resolved source entity details
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const notification = await db.notification.findFirst({
    where: { id, userId: session.userId },
  });

  if (!notification) {
    return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  }

  let sourceType: "ASSET_REQUEST" | "LEAVE_REQUEST" | "ANNOUNCEMENT" | "SYSTEM" = "SYSTEM";
  let sourceModule = "System Notification";
  let assetRequest: ResolvedAssetRequest | null = null;
  let leaveRequest: ResolvedLeaveRequest | null = null;

  const reqMatch = /\((REQ-\d+)\)/.exec(notification.title) ?? /\b(REQ-\d+)\b/.exec(notification.body ?? "");

  if (reqMatch || notification.link?.includes("asset-requests")) {
    sourceType = "ASSET_REQUEST";
    sourceModule = "Asset & Vehicle Requests";

    if (reqMatch) {
      assetRequest = await db.assetRequest.findUnique({
        where: { requestNo: reqMatch[1] },
        include: ASSET_REQ_INCLUDE,
      });
    } else if (session.employeeId) {
      assetRequest = await db.assetRequest.findFirst({
        where: { employeeId: session.employeeId },
        orderBy: { updatedAt: "desc" },
        include: ASSET_REQ_INCLUDE,
      });
    }
  } else if (notification.link?.includes("leave") || /leave/i.test(notification.title)) {
    sourceType = "LEAVE_REQUEST";
    sourceModule = "Attendance & Leave Management";

    if (session.employeeId) {
      leaveRequest = await db.leaveRequest.findFirst({
        where: { employeeId: session.employeeId },
        orderBy: { updatedAt: "desc" },
        include: LEAVE_REQ_INCLUDE,
      });
    }
  } else if (notification.link?.includes("announcements")) {
    sourceType = "ANNOUNCEMENT";
    sourceModule = "Company Announcements";
  }

  return NextResponse.json({
    notification,
    source: {
      sourceType,
      sourceModule,
      link: notification.link,
      assetRequest,
      leaveRequest,
    },
  });
}

// PATCH /api/notifications/[id] — mark single notification as read (or unread)
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const existing = await db.notification.findFirst({
    where: { id, userId: session.userId },
  });

  if (!existing) {
    return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const isRead = typeof body?.isRead === "boolean" ? body.isRead : true;

  const notification = await db.notification.update({
    where: { id: existing.id },
    data: { isRead },
  });

  const unreadCount = await db.notification.count({
    where: { userId: session.userId, isRead: false },
  });

  realtimeBus.emit({
    userIds: [session.userId],
    payload: {
      type: "notification",
      action: "READ",
      id: existing.id,
    },
  });

  return NextResponse.json({ notification, unreadCount });
}
