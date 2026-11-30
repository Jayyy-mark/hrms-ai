// Shift assignments API — list by Yangon date + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { yangonMidnightFromInput } from "@/lib/yangon-time";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const assignmentCreateSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee is required"),
  shiftId: z.string().trim().min(1, "Shift is required"),
  date: z.string().trim().regex(YMD_REGEX, "Date must use YYYY-MM-DD format"),
});

const assignmentInclude = {
  employee: {
    select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
  },
  shift: {
    select: { id: true, name: true, nameMy: true, color: true, startTime: true, endTime: true },
  },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/shifts/assignments?date=YYYY-MM-DD — assignments for one Yangon day
export async function GET(req: NextRequest) {
  const { error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const dateParam = req.nextUrl.searchParams.get("date") ?? "";
  if (!YMD_REGEX.test(dateParam)) {
    return NextResponse.json({ error: "date query parameter is required (YYYY-MM-DD)" }, { status: 400 });
  }
  const dayStart = yangonMidnightFromInput(dateParam);
  if (!dayStart) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600000);

  const assignments = await db.shiftAssignment.findMany({
    where: { date: { gte: dayStart, lt: dayEnd } },
    orderBy: { employee: { employeeNo: "asc" } },
    include: assignmentInclude,
  });

  return NextResponse.json({ assignments, date: dateParam });
}

// POST /api/shifts/assignments — assign an employee to a shift for one Yangon day
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = assignmentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const date = yangonMidnightFromInput(data.date);
  if (!date) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 });
  }

  const employee = await db.employee.findUnique({
    where: { id: data.employeeId },
    select: { id: true, firstName: true, lastName: true, employeeNo: true, isDeleted: true },
  });
  if (!employee || employee.isDeleted) {
    return NextResponse.json({ error: "Employee not found" }, { status: 400 });
  }

  const shift = await db.shift.findUnique({
    where: { id: data.shiftId },
    select: { id: true, name: true },
  });
  if (!shift) {
    return NextResponse.json({ error: "Shift not found" }, { status: 400 });
  }

  try {
    const assignment = await db.shiftAssignment.create({
      data: {
        employeeId: employee.id,
        shiftId: shift.id,
        date,
      },
      include: assignmentInclude,
    });

    const employeeName = `${employee.firstName} ${employee.lastName}`.trim();
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "ShiftAssignment",
      entityId: assignment.id,
      detail: `Assigned ${employee.employeeNo} ${employeeName} to shift "${shift.name}" on ${data.date}`,
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (e) {
    const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
    if (code === "P2002") {
      return NextResponse.json(
        { error: "This employee already has a shift assignment for this date" },
        { status: 400 }
      );
    }
    console.error("shift assignments api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
