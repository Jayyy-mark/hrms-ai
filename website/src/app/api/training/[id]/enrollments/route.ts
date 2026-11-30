// Training enrollments API — list + enroll (capacity & duplicate guarded)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGEMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const employeeSelect = {
  select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
} as const;

const enrollSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee is required"),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: "This employee is already enrolled in this training" }, { status: 400 });
  }
  console.error("training enrollments api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type RouteParams = { params: Promise<{ id: string }> };

// GET /api/training/:id/enrollments — enrollment list for one training
export async function GET(_req: NextRequest, { params }: RouteParams) {
  const { error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const training = await db.training.findUnique({
    where: { id },
    select: { id: true, title: true, capacity: true },
  });
  if (!training) {
    return NextResponse.json({ error: "Training not found" }, { status: 404 });
  }

  const enrollments = await db.trainingEnrollment.findMany({
    where: { trainingId: id },
    orderBy: { createdAt: "asc" },
    include: { employee: employeeSelect },
  });

  const enrolledCount = enrollments.filter((e) => e.status !== "DROPPED").length;

  return NextResponse.json({ enrollments, capacity: training.capacity, enrolledCount });
}

// POST /api/training/:id/enrollments — enroll an employee (capacity guarded)
export async function POST(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const training = await db.training.findUnique({
    where: { id },
    select: { id: true, title: true, capacity: true },
  });
  if (!training) {
    return NextResponse.json({ error: "Training not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const { employeeId } = parsed.data;

  // FK sanity check
  const employee = await db.employee.findUnique({
    where: { id: employeeId },
    select: { id: true, isDeleted: true, firstName: true, lastName: true },
  });
  if (!employee || employee.isDeleted) {
    return NextResponse.json({ error: "Employee not found" }, { status: 400 });
  }
  const employeeName = `${employee.firstName} ${employee.lastName}`.trim();

  // Duplicate guard (@@unique trainingId+employeeId). A DROPPED row still
  // occupies the unique key, so revive it instead of failing.
  const existing = await db.trainingEnrollment.findUnique({
    where: { trainingId_employeeId: { trainingId: id, employeeId } },
  });
  if (existing && existing.status !== "DROPPED") {
    return NextResponse.json(
      { error: `${employeeName} is already enrolled in this training` },
      { status: 400 }
    );
  }

  // Capacity guard: count active (non-dropped) enrollments
  const enrolledCount = await db.trainingEnrollment.count({
    where: { trainingId: id, status: { not: "DROPPED" } },
  });
  if (enrolledCount >= training.capacity) {
    return NextResponse.json({ error: "Training is full" }, { status: 400 });
  }

  try {
    const enrollment = existing
      ? await db.trainingEnrollment.update({
          where: { id: existing.id },
          data: { status: "ENROLLED", score: null, certificateUrl: null, completedAt: null },
          include: { employee: employeeSelect },
        })
      : await db.trainingEnrollment.create({
          data: { trainingId: id, employeeId, status: "ENROLLED" },
          include: { employee: employeeSelect },
        });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "ENROLL",
      entity: "TrainingEnrollment",
      entityId: enrollment.id,
      detail: `Enrolled ${employeeName} in training "${training.title}"`,
    });

    return NextResponse.json({ enrollment }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
