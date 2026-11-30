// Single training enrollment API — update (status / score / certificate) + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGEMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const ENROLLMENT_STATUSES = ["ENROLLED", "COMPLETED", "DROPPED"] as const;

const employeeSelect = {
  select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
} as const;

const enrollmentPatchSchema = z.object({
  status: z.enum(ENROLLMENT_STATUSES, { message: "Invalid status" }),
  score: z
    .number()
    .min(0, "Score cannot be negative")
    .max(100, "Score cannot exceed 100")
    .optional()
    .nullable(),
  certificateUrl: z
    .string()
    .trim()
    .max(500, "Certificate link is too long")
    .optional()
    .nullable()
    .transform((v) => v || null),
});

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2025") {
    return NextResponse.json({ error: "Enrollment not found" }, { status: 404 });
  }
  console.error("training enrollments api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type RouteParams = { params: Promise<{ id: string }> };

// PATCH /api/training/enrollments/:id — update status; completedAt stamped on COMPLETED
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.trainingEnrollment.findUnique({
    where: { id },
    include: { employee: employeeSelect, training: { select: { id: true, title: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Enrollment not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = enrollmentPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  const updateData: {
    status: string;
    score?: number | null;
    certificateUrl?: string | null;
    completedAt: Date | null;
  } = {
    status: data.status,
    completedAt: data.status === "COMPLETED" ? new Date() : null,
  };
  if (data.score !== undefined) updateData.score = data.score;
  if (data.certificateUrl !== undefined) updateData.certificateUrl = data.certificateUrl;

  try {
    const enrollment = await db.trainingEnrollment.update({
      where: { id },
      data: updateData,
      include: { employee: employeeSelect },
    });

    const employeeName = `${existing.employee.firstName} ${existing.employee.lastName}`.trim();
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: data.status === "COMPLETED" ? "COMPLETE" : "UPDATE",
      entity: "TrainingEnrollment",
      entityId: id,
      detail: `Enrollment of ${employeeName} in "${existing.training.title}" set to ${data.status}`,
    });

    return NextResponse.json({ enrollment });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}

// DELETE /api/training/enrollments/:id — drop the employee from the training
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.trainingEnrollment.findUnique({
    where: { id },
    include: { employee: employeeSelect, training: { select: { id: true, title: true } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Enrollment not found" }, { status: 404 });
  }

  try {
    await db.trainingEnrollment.delete({ where: { id } });

    const employeeName = `${existing.employee.firstName} ${existing.employee.lastName}`.trim();
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DROP",
      entity: "TrainingEnrollment",
      entityId: id,
      detail: `Dropped ${employeeName} from training "${existing.training.title}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
