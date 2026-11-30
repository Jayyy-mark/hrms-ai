// Payroll period generate API — create one payslip per active employee, DRAFT periods only.
// Idempotent guard: rejects when payslips already exist for the period.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { employeeScopeWhere, requireApiAccess } from "@/lib/guard";
import { overtimePayFor, taxFor, netPayFor } from "../../../calc";

const DAY_MS = 24 * 60 * 60 * 1000;

function friendlyError(e: unknown, message: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: message }, { status: 400 });
  }
  console.error("payroll api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// POST /api/payroll/periods/:id/generate
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, scope, error } = await requireApiAccess(req, "payroll", "create");
  if (error) return error;
  const session = ctx.session;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({ where: { id } });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }
  if (period.status !== "DRAFT") {
    return NextResponse.json({ error: "Payslips can only be generated for draft periods" }, { status: 400 });
  }

  const existingCount = await db.payroll.count({ where: { periodId: id } });
  if (existingCount > 0) {
    return NextResponse.json({ error: "Payslips already generated" }, { status: 400 });
  }

  const empScope = employeeScopeWhere(scope);
  const employees = await db.employee.findMany({
    where: { isDeleted: false, status: "ACTIVE", ...empScope },
    select: { id: true, baseSalary: true },
  });
  if (employees.length === 0) {
    return NextResponse.json({ error: "No active employees found" }, { status: 400 });
  }

  // Sum recorded overtime hours per employee within [startDate, endDate]
  // (endDate stored at UTC midnight → use exclusive upper bound of the next day).
  const rangeEndExclusive = new Date(period.endDate.getTime() + DAY_MS);
  const overtimeSums = await db.attendance.groupBy({
    by: ["employeeId"],
    _sum: { overtimeHours: true },
    where: {
      employeeId: { in: employees.map((e) => e.id) },
      date: { gte: period.startDate, lt: rangeEndExclusive },
    },
  });
  const overtimeByEmployee = new Map<string, number>(
    overtimeSums.map((s) => [s.employeeId, s._sum.overtimeHours ?? 0])
  );

  const rows = employees.map((e) => {
    const overtimeHours = overtimeByEmployee.get(e.id) ?? 0;
    const overtimePay = overtimePayFor(e.baseSalary, overtimeHours);
    const taxAmount = taxFor(e.baseSalary, 0, 0, 0);
    return {
      periodId: id,
      employeeId: e.id,
      baseSalary: e.baseSalary,
      allowances: 0,
      overtimePay,
      bonus: 0,
      deductions: 0,
      taxAmount,
      netPay: netPayFor(e.baseSalary, 0, 0, overtimePay, 0, taxAmount),
      status: "PENDING",
    };
  });

  try {
    const updated = await db.$transaction(async (tx) => {
      await tx.payroll.createMany({ data: rows });
      return tx.payrollPeriod.update({
        where: { id },
        data: { status: "PROCESSING" },
        select: { id: true, name: true, status: true },
      });
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "GENERATE",
      entity: "PayrollPeriod",
      entityId: id,
      detail: `Generated ${rows.length} payslips for payroll period "${period.name}"`,
    });

    return NextResponse.json(
      { period: { id: updated.id, name: updated.name, status: updated.status }, generated: rows.length },
      { status: 201 }
    );
  } catch (e) {
    // Unique (periodId, employeeId) hit → someone generated concurrently.
    return friendlyError(e, "Payslips already generated");
  }
}
