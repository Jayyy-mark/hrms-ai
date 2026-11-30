// Lightweight employee list for pickers (department head select, etc.)
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { collectCompanySubtreeIds, getAccessContext, resolveCompanyScope } from "@/lib/guard";

const VIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

// GET /api/employees-lite — minimal { id, name, employeeNo } list for select inputs (scoped)
export async function GET() {
  const { error } = await requireAuth(VIEW_ROLES);
  if (error) return error;

  let scopeWhere: Record<string, unknown> = { isDeleted: false };
  const ctx = await getAccessContext();
  if (ctx) {
    const scope = await resolveCompanyScope(ctx, null);
    if (scope.companyId) {
      const ids = await collectCompanySubtreeIds(scope.companyId);
      scopeWhere = { isDeleted: false, department: { companyId: { in: ids } } };
    }
  }

  const employees = await db.employee.findMany({
    where: scopeWhere,
    orderBy: { employeeNo: "asc" },
    take: 500,
    select: { id: true, firstName: true, lastName: true, employeeNo: true },
  });

  return NextResponse.json({
    employees: employees.map((e) => ({
      id: e.id,
      name: `${e.firstName} ${e.lastName}`.trim(),
      employeeNo: e.employeeNo,
    })),
  });
}
