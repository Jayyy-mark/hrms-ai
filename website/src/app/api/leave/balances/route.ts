import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

// GET /api/leave/balances — current-year balances for the signed-in employee.
// Lazily provisions missing rows: any active leave type without a balance for
// the current year is auto-created with entitledDays = LeaveType.defaultDays.
export async function GET() {
  const { session, error } = await requireAuth();
  if (error) return error;

  if (!session.employeeId) {
    return NextResponse.json({ balances: [] });
  }

  const year = new Date().getFullYear();

  const [types, balances] = await Promise.all([
    db.leaveType.findMany({ where: { isActive: true }, orderBy: { name: "asc" } }),
    db.leaveBalance.findMany({
      where: { employeeId: session.employeeId, year },
      include: {
        leaveType: {
          select: { id: true, name: true, nameMy: true, color: true, defaultDays: true, isPaid: true },
        },
      },
    }),
  ]);

  // Auto-create missing balances for active types (loop create per spec).
  for (const type of types) {
    if (!balances.some((b) => b.leaveTypeId === type.id)) {
      const created = await db.leaveBalance.create({
        data: {
          employeeId: session.employeeId,
          leaveTypeId: type.id,
          year,
          entitledDays: type.defaultDays,
          usedDays: 0,
        },
        include: {
          leaveType: {
            select: { id: true, name: true, nameMy: true, color: true, defaultDays: true, isPaid: true },
          },
        },
      });
      balances.push(created);
    }
  }

  balances.sort((a, b) => a.leaveType.name.localeCompare(b.leaveType.name));

  return NextResponse.json({
    balances: balances.map((b) => ({
      id: b.id,
      leaveType: {
        id: b.leaveType.id,
        name: b.leaveType.name,
        nameMy: b.leaveType.nameMy,
        color: b.leaveType.color,
        defaultDays: b.leaveType.defaultDays,
        isPaid: b.leaveType.isPaid,
      },
      entitledDays: b.entitledDays,
      usedDays: b.usedDays,
      remaining: b.entitledDays - b.usedDays,
    })),
  });
}
