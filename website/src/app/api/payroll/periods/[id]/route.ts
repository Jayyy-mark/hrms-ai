// Payroll period detail API — view (with payslips), edit while DRAFT, delete while DRAFT
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

const periodSelect = {
  id: true,
  name: true,
  startDate: true,
  endDate: true,
  status: true,
  createdAt: true,
} as const;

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

// GET /api/payroll/periods/:id — period + payslips ordered by employeeNo
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({ where: { id }, select: periodSelect });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }

  const payrolls = await db.payroll.findMany({
    where: { periodId: id },
    orderBy: { employee: { employeeNo: "asc" } },
    select: {
      id: true,
      employeeId: true,
      baseSalary: true,
      allowances: true,
      overtimePay: true,
      bonus: true,
      deductions: true,
      taxAmount: true,
      netPay: true,
      status: true,
      paidAt: true,
      note: true,
      ...payrollInclude,
    },
  });

  return NextResponse.json({ period, payrolls });
}

const periodUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(4, "Period name must be at least 4 characters (e.g. 2025-01)")
    .max(40, "Period name is too long")
    .optional(),
  startDate: z.string().regex(ISO_DATE, "Period start date is invalid").optional(),
  endDate: z.string().regex(ISO_DATE, "Period end date is invalid").optional(),
});

// PATCH /api/payroll/periods/:id — rename/reschedule while DRAFT only
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.payrollPeriod.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }
  if (existing.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft periods can be edited" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = periodUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.name === undefined && data.startDate === undefined && data.endDate === undefined) {
    return NextResponse.json({ error: "No changes to save" }, { status: 400 });
  }

  const name = data.name ?? existing.name;
  const startDate = data.startDate ? toUtcDate(data.startDate) : existing.startDate;
  const endDate = data.endDate ? toUtcDate(data.endDate) : existing.endDate;
  if (endDate.getTime() < startDate.getTime()) {
    return NextResponse.json({ error: "End date must be on or after the start date" }, { status: 400 });
  }

  if (name !== existing.name) {
    const duplicate = await db.payrollPeriod.findFirst({
      where: { name, id: { not: id } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: `Payroll period "${name}" already exists` }, { status: 400 });
    }
  }

  try {
    const period = await db.payrollPeriod.update({
      where: { id },
      data: { name, startDate, endDate },
      select: periodSelect,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "PayrollPeriod",
      entityId: id,
      detail: `Updated payroll period "${period.name}"`,
    });

    return NextResponse.json({ period });
  } catch (e) {
    const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
    if (code === "P2002") {
      return NextResponse.json({ error: `Payroll period "${name}" already exists` }, { status: 400 });
    }
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/payroll/periods/:id — only DRAFT (removes any payslips too)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({
    where: { id },
    select: { id: true, name: true, status: true },
  });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }
  if (period.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft periods can be deleted" }, { status: 400 });
  }

  try {
    await db.$transaction([
      db.payroll.deleteMany({ where: { periodId: id } }),
      db.payrollPeriod.delete({ where: { id } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "PayrollPeriod",
      entityId: id,
      detail: `Deleted payroll period "${period.name}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
