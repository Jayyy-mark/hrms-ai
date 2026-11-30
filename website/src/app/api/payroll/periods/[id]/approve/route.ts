// Payroll period approve API — bulk approve all PENDING payslips, PROCESSING periods only.
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// POST /api/payroll/periods/:id/approve
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const period = await db.payrollPeriod.findUnique({ where: { id } });
  if (!period) {
    return NextResponse.json({ error: "Payroll period not found" }, { status: 404 });
  }
  if (period.status !== "PROCESSING") {
    return NextResponse.json({ error: "Only processing periods can be approved" }, { status: 400 });
  }

  try {
    const result = await db.payroll.updateMany({
      where: { periodId: id, status: "PENDING" },
      data: { status: "APPROVED" },
    });

    const updated = await db.payrollPeriod.update({
      where: { id },
      data: { status: "APPROVED" },
      select: { id: true, name: true, status: true },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "APPROVE",
      entity: "PayrollPeriod",
      entityId: id,
      detail: `Approved ${result.count} payslips in payroll period "${period.name}"`,
    });

    return NextResponse.json({ period: updated, approved: result.count });
  } catch (e) {
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
