// Shift assignment detail API — remove (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { yangonDateString } from "@/lib/yangon-time";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// DELETE /api/shifts/assignments/:id
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const assignment = await db.shiftAssignment.findUnique({
    where: { id },
    select: {
      id: true,
      date: true,
      employee: { select: { employeeNo: true, firstName: true, lastName: true } },
      shift: { select: { name: true } },
    },
  });
  if (!assignment) {
    return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  }

  try {
    await db.shiftAssignment.delete({ where: { id } });

    const employeeName = `${assignment.employee.firstName} ${assignment.employee.lastName}`.trim();
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "ShiftAssignment",
      entityId: id,
      detail: `Removed ${assignment.employee.employeeNo} ${employeeName} from shift "${assignment.shift.name}" on ${yangonDateString(assignment.date)}`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("shift assignments api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
