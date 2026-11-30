// Reports: payroll cost for the last 6 periods that have payroll runs (RBAC + 3-tier scoped).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "reports", "view");
  if (error) return error;

  const relScope = employeeRelationScopeWhere(scope);

  // Period names are "YYYY-MM", so name desc == newest first.
  const periods = await db.payrollPeriod.findMany({
    where: { payrolls: { some: relScope } },
    orderBy: { name: "desc" },
    take: 6,
    select: {
      name: true,
      payrolls: { where: relScope, select: { netPay: true, status: true } },
    },
  });

  const results = periods.map((period) => {
    let totalNet = 0;
    let paid = 0;
    for (const p of period.payrolls) {
      totalNet += p.netPay;
      if (p.status === "PAID") paid += 1;
    }
    return { name: period.name, totalNet, paid, count: period.payrolls.length };
  });

  return NextResponse.json({ periods: results });
}
