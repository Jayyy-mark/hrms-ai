import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { parseHHMM, yangonTodayMidnightUtc } from "@/lib/yangon-time";

const BREAK_MINUTES = 60;
const DEFAULT_START_MINUTES = 9 * 60; // 09:00 fallback
const DEFAULT_END_MINUTES = 17 * 60 + 30; // 17:30 fallback

// POST /api/attendance/check-out — punch out and compute worked/overtime hours.
export async function POST() {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!session.employeeId) {
    return NextResponse.json({ error: "No employee profile linked" }, { status: 400 });
  }

  const date = yangonTodayMidnightUtc();
  const existing = await db.attendance.findUnique({
    where: { employeeId_date: { employeeId: session.employeeId, date } },
  });
  if (!existing || !existing.checkIn) {
    return NextResponse.json({ error: "No check-in found for today" }, { status: 400 });
  }
  if (existing.checkOut) {
    return NextResponse.json({ error: "Already checked out today" }, { status: 400 });
  }

  const settings = await getSettings();
  const startMin = parseHHMM(settings.workStartTime) ?? DEFAULT_START_MINUTES;
  const endMin = parseHHMM(settings.workEndTime) ?? DEFAULT_END_MINUTES;
  const standardHours = Math.max(0, (endMin - startMin) / 60 - BREAK_MINUTES / 60);

  const checkOut = new Date();
  const rawHours = (checkOut.getTime() - existing.checkIn.getTime()) / 3600000 - BREAK_MINUTES / 60;
  const workHours = Math.round(Math.max(0, rawHours) * 10) / 10;
  const overtimeHours = Math.round(Math.max(0, workHours - standardHours) * 10) / 10;

  // Status (PRESENT/LATE) stays as set at check-in.
  const attendance = await db.attendance.update({
    where: { id: existing.id },
    data: { checkOut, workHours, overtimeHours },
  });

  return NextResponse.json({ attendance });
}
