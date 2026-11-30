import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { yangonTodayMidnightUtc } from "@/lib/yangon-time";

// GET /api/attendance/today — today's own attendance record + schedule info.
export async function GET() {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!session.employeeId) {
    return NextResponse.json({ error: "No employee profile linked" }, { status: 400 });
  }

  const date = yangonTodayMidnightUtc();
  const attendance = await db.attendance.findFirst({
    where: { employeeId: session.employeeId, date },
  });

  const settings = await getSettings();

  return NextResponse.json({
    attendance: attendance ?? null,
    serverNow: new Date().toISOString(),
    workStartTime: settings.workStartTime,
    workEndTime: settings.workEndTime,
    graceMinutes: Number.parseInt(settings.lateGraceMinutes ?? "15", 10) || 0,
  });
}
