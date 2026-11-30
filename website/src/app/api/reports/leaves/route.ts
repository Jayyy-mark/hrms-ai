// Reports: leave days used per leave type for the current Yangon year (RBAC + 3-tier scoped).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";
import { yangonNow } from "@/lib/yangon-time";

const YANGON_OFFSET = 6.5 * 3600000;

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "reports", "view");
  if (error) return error;

  const yNow = yangonNow();
  const yearStart = new Date(Date.UTC(yNow.getFullYear(), 0, 1) - YANGON_OFFSET);
  const relScope = employeeRelationScopeWhere(scope);

  const [typeGroups, leaveTypes, pendingCount] = await Promise.all([
    db.leaveRequest.groupBy({
      by: ["leaveTypeId"],
      _sum: { days: true },
      where: { status: "APPROVED", startDate: { gte: yearStart }, ...relScope },
    }),
    db.leaveType.findMany({ select: { id: true, name: true, nameMy: true } }),
    db.leaveRequest.count({ where: { status: "PENDING", ...relScope } }),
  ]);

  const typeById = new Map(leaveTypes.map((t) => [t.id, t]));
  const usage = typeGroups
    .map((g) => {
      const lt = typeById.get(g.leaveTypeId);
      return {
        leaveTypeName: lt?.name ?? "Unknown",
        nameMy: lt?.nameMy ?? null,
        days: g._sum.days ?? 0,
      };
    })
    .sort((a, b) => b.days - a.days);

  return NextResponse.json({ usage, pendingCount, year: yNow.getFullYear() });
}
