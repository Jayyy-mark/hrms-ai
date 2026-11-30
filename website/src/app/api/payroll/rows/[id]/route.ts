// Payroll row (payslip) API — adjust allowances/bonus/deductions while PENDING.
// Tax and net pay are recomputed server-side with the same money-safe integer formula
// used at generation time (overtime pay stays as generated).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { taxFor, netPayFor } from "../../calc";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

const rowUpdateSchema = z.object({
  allowances: z
    .number({ message: "Allowances must be a number" })
    .int("Allowances must be a whole number of kyat")
    .min(0, "Allowances cannot be negative")
    .optional(),
  bonus: z
    .number({ message: "Bonus must be a number" })
    .int("Bonus must be a whole number of kyat")
    .min(0, "Bonus cannot be negative")
    .optional(),
  deductions: z
    .number({ message: "Deductions must be a number" })
    .int("Deductions must be a whole number of kyat")
    .min(0, "Deductions cannot be negative")
    .optional(),
  note: z.string().trim().transform((v) => v || null).nullable().optional(),
});

const payrollInclude = {
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      fullNameMy: true,
      baseSalary: true,
      position: { select: { title: true, titleMy: true } },
    },
  },
} as const;

// PATCH /api/payroll/rows/:id — adjust a PENDING payslip
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.payroll.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
  }
  if (existing.status !== "PENDING") {
    return NextResponse.json({ error: "Only pending payslips can be edited" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = rowUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const allowances = data.allowances ?? existing.allowances;
  const bonus = data.bonus ?? existing.bonus;
  const deductions = data.deductions ?? existing.deductions;
  const taxAmount = taxFor(existing.baseSalary, allowances, bonus, deductions);
  const netPay = netPayFor(existing.baseSalary, allowances, bonus, existing.overtimePay, deductions, taxAmount);

  try {
    const payroll = await db.payroll.update({
      where: { id },
      data: { allowances, bonus, deductions, taxAmount, netPay, note: data.note ?? existing.note },
      include: payrollInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Payroll",
      entityId: id,
      detail: `Adjusted payslip for ${payroll.employee.employeeNo} (net pay ${netPay} Ks)`,
    });

    return NextResponse.json({ payroll });
  } catch (e) {
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
