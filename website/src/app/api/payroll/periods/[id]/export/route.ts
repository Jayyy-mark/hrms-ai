// Payroll period CSV export — employeeNo, name, salary breakdown, net pay, status.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const CSV_HEADERS = [
  "Employee No",
  "Name",
  "Base Salary",
  "Allowances",
  "Overtime Pay",
  "Bonus",
  "Deductions",
  "Tax",
  "Net Pay",
  "Status",
];

function csvEscape(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function csvField(value: string | number): string {
  return csvEscape(String(value));
}

// GET /api/payroll/periods/:id/export — CSV download
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({ where: { id }, select: { name: true } });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }

  const payrolls = await db.payroll.findMany({
    where: { periodId: id },
    orderBy: { employee: { employeeNo: "asc" } },
    select: {
      baseSalary: true,
      allowances: true,
      overtimePay: true,
      bonus: true,
      deductions: true,
      taxAmount: true,
      netPay: true,
      status: true,
      employee: { select: { employeeNo: true, firstName: true, lastName: true, fullNameMy: true } },
    },
  });

  const lines: string[] = [CSV_HEADERS.join(",")];
  for (const p of payrolls) {
    const name = `${p.employee.firstName} ${p.employee.lastName}`.trim();
    lines.push(
      [
        csvField(p.employee.employeeNo),
        csvField(name),
        csvField(p.baseSalary),
        csvField(p.allowances),
        csvField(p.overtimePay),
        csvField(p.bonus),
        csvField(p.deductions),
        csvField(p.taxAmount),
        csvField(p.netPay),
        csvField(p.status),
      ].join(",")
    );
  }

  // BOM keeps Excel happy with UTF-8 (names may contain Burmese script).
  const csv = "\uFEFF" + lines.join("\r\n") + "\r\n";
  const safeName = period.name.replace(/[^A-Za-z0-9._-]+/g, "-");

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payroll-${safeName}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
