// Reports: daily attendance for the last 30 Yangon calendar days.
// Mirrors the dashboard trend computation (see src/app/dashboard/page.tsx):
// attendance.date = real UTC instant of Yangon midnight for that day.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";
import {
  yangonDateString,
  yangonMidnightUtc,
  yangonTodayMidnightUtc,
} from "@/lib/yangon-time";

const DAYS = 30;

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "reports", "view");
  if (error) return error;

  const dayStart = yangonTodayMidnightUtc();
  const windowStart = new Date(dayStart.getTime() - (DAYS - 1) * 24 * 3600000);
  const windowEnd = new Date(dayStart.getTime() + 24 * 3600000);

  const rows = await db.attendance.findMany({
    where: {
      date: { gte: windowStart, lt: windowEnd },
      ...employeeRelationScopeWhere(scope),
    },
    select: { date: true, status: true },
  });

  type DayPoint = {
    date: string;
    label: string;
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    total: number;
    attendanceRate: number;
  };

  // Pre-seed all 30 Yangon days so gaps render as zero rows.
  const dayMap = new Map<number, DayPoint>();
  for (let i = 0; i < DAYS; i++) {
    const midnightMs = windowStart.getTime() + i * 24 * 3600000;
    const dateStr = yangonDateString(new Date(midnightMs));
    dayMap.set(midnightMs, {
      date: dateStr,
      label: new Date(`${dateStr}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      }),
      present: 0,
      late: 0,
      absent: 0,
      onLeave: 0,
      total: 0,
      attendanceRate: 0,
    });
  }

  for (const row of rows) {
    const point = dayMap.get(yangonMidnightUtc(row.date).getTime());
    if (!point) continue;
    point.total += 1;
    if (row.status === "PRESENT" || row.status === "HALF_DAY") point.present += 1;
    else if (row.status === "LATE") point.late += 1;
    else if (row.status === "ABSENT") point.absent += 1;
    else if (row.status === "ON_LEAVE") point.onLeave += 1;
  }

  let presentSum = 0;
  let denominatorSum = 0;
  const days = Array.from(dayMap.values()).map((d) => {
    presentSum += d.present;
    denominatorSum += d.present + d.late + d.absent + d.onLeave;
    const denominator = d.present + d.late + d.absent + d.onLeave;
    d.attendanceRate = denominator > 0 ? Math.round((d.present / denominator) * 100) : 0;
    return d;
  });

  const overallRate = denominatorSum > 0 ? Math.round((presentSum / denominatorSum) * 100) : 0;

  return NextResponse.json({ days, overallRate });
}
