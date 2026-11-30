// Reports: turnover snapshot for the current Yangon year (RBAC + 3-tier scoped).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { employeeScopeWhere, requireApiAccess } from "@/lib/guard";
import { yangonNow } from "@/lib/yangon-time";

const YANGON_OFFSET = 6.5 * 3600000;

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "reports", "view");
  if (error) return error;

  const yNow = yangonNow();
  const yearStart = new Date(Date.UTC(yNow.getFullYear(), 0, 1) - YANGON_OFFSET);
  const empScope = employeeScopeWhere(scope);

  const [headcount, joinedThisYear, leftThisYear] = await Promise.all([
    db.employee.count({ where: { isDeleted: false, ...empScope } }),
    db.employee.count({ where: { joinDate: { gte: yearStart }, ...empScope } }),
    db.employee.count({ where: { status: "RESIGNED", updatedAt: { gte: yearStart }, ...empScope } }),
  ]);

  return NextResponse.json({ headcount, joinedThisYear, leftThisYear, currentYear: yNow.getFullYear() });
}
