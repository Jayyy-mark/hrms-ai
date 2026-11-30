// Payroll period pay API — mark all APPROVED payslips PAID, APPROVED periods only.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// POST /api/payroll/periods/:id/pay
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({ where: { id } });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }
  if (period.status !== "APPROVED") {
    return NextResponse.json({ error: "Only approved periods can be paid" }, { status: 400 });
  }

  try {
    const paidAt = new Date();
    const result = await db.payroll.updateMany({
      where: { periodId: id, status: "APPROVED" },
      data: { status: "PAID", paidAt },
    });

    const updated = await db.payrollPeriod.update({
      where: { id },
      data: { status: "PAID" },
      select: { id: true, name: true, status: true },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "PAY",
      entity: "PayrollPeriod",
      entityId: id,
      detail: `Marked ${result.count} payslips paid in payroll period "${period.name}"`,
    });

    return NextResponse.json({ period: updated, paid: result.count });
  } catch (e) {
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
