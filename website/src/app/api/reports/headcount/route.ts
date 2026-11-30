// Reports: headcount by department / gender / employment type (RBAC + 3-tier scoped).
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { departmentScopeWhere, employeeScopeWhere, requireApiAccess } from "@/lib/guard";

export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "reports", "view");
  if (error) return error;

  const empScope = employeeScopeWhere(scope);
  const deptScope = await departmentScopeWhere(scope);

  const [deptGroups, deptRows, genderGroups, typeGroups] = await Promise.all([
    db.employee.groupBy({
      by: ["departmentId"],
      _count: { _all: true },
      where: { isDeleted: false, departmentId: { not: null }, ...empScope },
      orderBy: { _count: { departmentId: "desc" } },
    }),
    db.department.findMany({ where: deptScope, select: { id: true, name: true, nameMy: true } }),
    db.employee.groupBy({
      by: ["gender"],
      _count: { _all: true },
      where: { isDeleted: false, gender: { not: null }, ...empScope },
    }),
    db.employee.groupBy({
      by: ["employmentType"],
      _count: { _all: true },
      where: { isDeleted: false, ...empScope },
    }),
  ]);

  const deptNameById = new Map(deptRows.map((d) => [d.id, d]));
  const byDepartment = deptGroups
    .map((g) => {
      const dept = deptNameById.get(g.departmentId ?? "");
      return { name: dept?.name ?? "Unknown", nameMy: dept?.nameMy ?? null, count: g._count._all };
    })
    .sort((a, b) => b.count - a.count);

  const byGender = genderGroups
    .map((g) => ({ name: g.gender ?? "OTHER", count: g._count._all }))
    .sort((a, b) => b.count - a.count);

  const byType = typeGroups
    .map((g) => ({ name: g.employmentType, count: g._count._all }))
    .sort((a, b) => b.count - a.count);

  return NextResponse.json({ byDepartment, byGender, byType });
}
