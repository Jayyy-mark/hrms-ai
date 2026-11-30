// Payroll row (payslip) approve API — PENDING → APPROVED
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const PAYROLL_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// POST /api/payroll/rows/:id/approve
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(PAYROLL_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.payroll.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      employee: { select: { employeeNo: true, firstName: true, lastName: true } },
      period: { select: { id: true, name: true } },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Payslip not found" }, { status: 404 });
  }
  if (existing.status !== "PENDING") {
    return NextResponse.json({ error: "Only pending payslips can be approved" }, { status: 400 });
  }

  try {
    const payroll = await db.payroll.update({
      where: { id },
      data: { status: "APPROVED", processedById: session.userId },
      select: { id: true, status: true },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "APPROVE",
      entity: "Payroll",
      entityId: id,
      detail: `Approved payslip for ${existing.employee.employeeNo} (${existing.employee.firstName} ${existing.employee.lastName}) in period "${existing.period.name}"`,
    });

    return NextResponse.json({ payroll });
  } catch (e) {
    console.error("payroll api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
