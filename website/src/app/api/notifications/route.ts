import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { realtimeBus } from "@/lib/realtime";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const unreadOnly = sp.get("unreadOnly") === "1" || sp.get("unreadOnly") === "true";
  const limitParam = Number.parseInt(sp.get("limit") ?? "30", 10);
  const take = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(100, limitParam) : 30;

  const [notifications, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: {
        userId: session.userId,
        ...(unreadOnly ? { isRead: false } : {}),
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
    db.notification.count({
      where: { userId: session.userId, isRead: false },
    }),
  ]);

  return NextResponse.json({ notifications, unreadCount });
}

export async function PUT() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await db.notification.updateMany({
    where: { userId: session.userId, isRead: false },
    data: { isRead: true },
  });

  realtimeBus.emit({
    userIds: [session.userId],
    payload: {
      type: "notification",
      action: "READ_ALL",
    },
  });

  return NextResponse.json({ ok: true, unreadCount: 0 });
}
