import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { parseHHMM, yangonNow, yangonTodayMidnightUtc } from "@/lib/yangon-time";

const DEFAULT_START_MINUTES = 9 * 60; // fallback if neither shift nor settings define start time

// POST /api/attendance/check-in — punch in for today (shift-aware, upsert-safe).
export async function POST() {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!session.employeeId) {
    return NextResponse.json({ error: "No employee profile linked" }, { status: 400 });
  }

  const date = yangonTodayMidnightUtc();
  const [existing, shiftAssignment, settings] = await Promise.all([
    db.attendance.findUnique({
      where: { employeeId_date: { employeeId: session.employeeId, date } },
    }),
    db.shiftAssignment.findUnique({
      where: { employeeId_date: { employeeId: session.employeeId, date } },
      include: { shift: { select: { startTime: true, graceMinutes: true, isActive: true } } },
    }),
    getSettings(),
  ]);

  if (existing?.checkIn) {
    return NextResponse.json({ error: "Already checked in today" }, { status: 400 });
  }

  const activeShift = shiftAssignment?.shift?.isActive ? shiftAssignment.shift : null;
  const startMin =
    (activeShift ? parseHHMM(activeShift.startTime) : null) ??
    parseHHMM(settings.workStartTime) ??
    DEFAULT_START_MINUTES;
  const grace =
    activeShift?.graceMinutes ??
    (Number.parseInt(settings.lateGraceMinutes ?? "15", 10) || 0);

  const now = yangonNow(); // local getters = Yangon wall time
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const lateMinutes = nowMinutes > startMin + grace ? nowMinutes - startMin : 0;
  const status = lateMinutes > 0 ? "LATE" : "PRESENT";
  const realNow = new Date();

  const attendance = existing
    ? await db.attendance.update({
        where: { id: existing.id },
        data: { checkIn: realNow, status, lateMinutes },
      })
    : await db.attendance.create({
        data: { employeeId: session.employeeId, date, checkIn: realNow, status, lateMinutes },
      });

  return NextResponse.json({ attendance });
}
