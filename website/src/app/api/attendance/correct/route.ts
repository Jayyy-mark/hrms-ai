import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logAudit, requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ATTENDANCE_STATUSES } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import {
  parseHHMM,
  yangonMidnightFromInput,
  yangonMidnightUtc,
} from "@/lib/yangon-time";

const BREAK_MINUTES = 60;
const CORRECT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];
const DEFAULT_START_MINUTES = 9 * 60; // 09:00 fallback
const DEFAULT_END_MINUTES = 17 * 60 + 30; // 17:30 fallback

const correctSchema = z.object({
  employeeId: z.string().min(1, "employeeId is required"),
  date: z.string().min(1, "date is required"),
  status: z.enum(ATTENDANCE_STATUSES),
  checkIn: z.string().optional(),
  checkOut: z.string().optional(),
  note: z.string().optional(),
});

// "HH:MM" = Yangon wall time on the attendance day; full ISO = that instant.
function timeToInstant(midnightUtc: Date, value: string): Date | null {
  const mins = parseHHMM(value);
  if (mins != null) return new Date(midnightUtc.getTime() + mins * 60000);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

// POST /api/attendance/correct — management-only manual create/fix of a record.
export async function POST(request: NextRequest) {
  const { session, error } = await requireAuth(CORRECT_ROLES);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const parsedBody = correctSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400 }
    );
  }
  const input = parsedBody.data;

  const midnight =
    yangonMidnightFromInput(input.date) ??
    (() => {
      const parsed = new Date(input.date);
      return Number.isNaN(parsed.getTime()) ? null : yangonMidnightUtc(parsed);
    })();
  if (!midnight) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  const employee = await db.employee.findUnique({ where: { id: input.employeeId } });
  if (!employee || employee.isDeleted) {
    return NextResponse.json({ error: "Employee not found" }, { status: 400 });
  }

  const settings = await getSettings();
  const startMin = parseHHMM(settings.workStartTime) ?? DEFAULT_START_MINUTES;
  const endMin = parseHHMM(settings.workEndTime) ?? DEFAULT_END_MINUTES;
  const grace = Number.parseInt(settings.lateGraceMinutes ?? "15", 10) || 0;
  const standardHours = Math.max(0, (endMin - startMin) / 60 - BREAK_MINUTES / 60);

  const checkInAt = input.checkIn ? timeToInstant(midnight, input.checkIn) : undefined;
  if (input.checkIn && !checkInAt) {
    return NextResponse.json({ error: "Invalid check-in time" }, { status: 400 });
  }
  const checkOutAt = input.checkOut ? timeToInstant(midnight, input.checkOut) : undefined;
  if (input.checkOut && !checkOutAt) {
    return NextResponse.json({ error: "Invalid check-out time" }, { status: 400 });
  }

  const existing = await db.attendance.findUnique({
    where: { employeeId_date: { employeeId: input.employeeId, date: midnight } },
  });

  // Non-working statuses clear punch times unless explicitly provided.
  const clearsTimes = ["ABSENT", "ON_LEAVE", "HOLIDAY"].includes(input.status);
  const finalCheckIn: Date | null =
    checkInAt !== undefined ? checkInAt : clearsTimes ? null : (existing?.checkIn ?? null);
  const finalCheckOut: Date | null =
    checkOutAt !== undefined ? checkOutAt : clearsTimes ? null : (existing?.checkOut ?? null);

  let lateMinutes = 0;
  if (finalCheckIn) {
    const shifted = new Date(finalCheckIn.getTime() + 6.5 * 3600000); // Yangon wall time
    const wallMinutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
    lateMinutes = wallMinutes > startMin + grace ? wallMinutes - startMin : 0;
  } else if (input.status === "LATE") {
    lateMinutes = existing?.lateMinutes ?? 0;
  }

  let workHours = existing?.workHours ?? 0;
  let overtimeHours = existing?.overtimeHours ?? 0;
  if (finalCheckIn && finalCheckOut) {
    const rawHours =
      (finalCheckOut.getTime() - finalCheckIn.getTime()) / 3600000 - BREAK_MINUTES / 60;
    workHours = round1(Math.max(0, rawHours));
    overtimeHours = round1(Math.max(0, workHours - standardHours));
  }

  const note =
    input.note === undefined
      ? (existing?.note ?? null)
      : input.note.trim() === ""
        ? null
        : input.note.trim();

  const data = {
    status: input.status,
    checkIn: finalCheckIn,
    checkOut: finalCheckOut,
    lateMinutes,
    workHours,
    overtimeHours,
    isCorrected: true,
    note,
  };

  const attendance = existing
    ? await db.attendance.update({ where: { id: existing.id }, data })
    : await db.attendance.create({
        data: { employeeId: input.employeeId, date: midnight, ...data },
      });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "CORRECT",
    entity: "Attendance",
    entityId: attendance.id,
    detail: `${employee.employeeNo} @ ${input.date} -> ${input.status}${note ? ` (${note})` : ""}`,
  });

  return NextResponse.json({ attendance });
}
