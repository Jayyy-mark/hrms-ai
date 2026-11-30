// Training detail API — update + delete (removes enrollments first)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGEMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const TRAINING_STATUSES = ["PLANNED", "ONGOING", "COMPLETED", "CANCELLED"] as const;

const trainingInclude = {
  instructor: { select: { id: true, name: true, nameMy: true } },
  _count: { select: { enrollments: { where: { status: { not: "DROPPED" } } } } },
} as const;

const optionalText = z
  .string()
  .trim()
  .max(2000, "Text is too long")
  .optional()
  .nullable()
  .transform((v) => v || null);

const trainingPatchSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120, "Title is too long").optional(),
  titleMy: optionalText,
  description: optionalText,
  instructorId: z.string().trim().optional().nullable().transform((v) => v || null),
  startDate: z.coerce.date({ message: "Start date is required" }).optional(),
  endDate: z.coerce.date({ message: "End date is required" }).optional(),
  location: optionalText,
  capacity: z.coerce
    .number()
    .int("Capacity must be a whole number")
    .min(1, "Capacity must be at least 1")
    .max(10000, "Capacity is too large")
    .optional(),
  status: z.enum(TRAINING_STATUSES, { message: "Invalid status" }).optional(),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2025") {
    return NextResponse.json({ error: "Training not found" }, { status: 404 });
  }
  console.error("training api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type RouteParams = { params: Promise<{ id: string }> };

// PATCH /api/training/:id — update fields and/or status
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.training.findUnique({ where: { id }, select: { id: true, title: true, startDate: true, endDate: true } });
  if (!existing) {
    return NextResponse.json({ error: "Training not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = trainingPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const updateData: {
    title?: string;
    titleMy?: string | null;
    description?: string | null;
    instructorId?: string | null;
    startDate?: Date;
    endDate?: Date;
    location?: string | null;
    capacity?: number;
    status?: string;
  } = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.titleMy !== undefined) updateData.titleMy = data.titleMy;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.instructorId !== undefined) updateData.instructorId = data.instructorId;
  if (data.startDate !== undefined) updateData.startDate = data.startDate;
  if (data.endDate !== undefined) updateData.endDate = data.endDate;
  if (data.location !== undefined) updateData.location = data.location;
  if (data.capacity !== undefined) updateData.capacity = data.capacity;
  if (data.status !== undefined) updateData.status = data.status;

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  // Date sanity: validate the merged range (new values or fall back to stored ones)
  const startDate = updateData.startDate ?? existing.startDate;
  const endDate = updateData.endDate ?? existing.endDate;
  if (endDate.getTime() < startDate.getTime()) {
    return NextResponse.json({ error: "End date must be on or after the start date" }, { status: 400 });
  }

  // FK sanity check for instructor (User id)
  if (updateData.instructorId) {
    const instructor = await db.user.findUnique({
      where: { id: updateData.instructorId },
      select: { id: true, isActive: true },
    });
    if (!instructor || !instructor.isActive) {
      return NextResponse.json({ error: "Instructor not found" }, { status: 400 });
    }
  }

  try {
    const training = await db.training.update({
      where: { id },
      data: updateData,
      include: trainingInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Training",
      entityId: id,
      detail: `Updated training "${training.title}"${updateData.status ? ` (status: ${updateData.status})` : ""}`,
    });

    return NextResponse.json({ training });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}

// DELETE /api/training/:id — removes enrollments then the training itself
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.training.findUnique({ where: { id }, select: { id: true, title: true } });
  if (!existing) {
    return NextResponse.json({ error: "Training not found" }, { status: 404 });
  }

  try {
    await db.$transaction([
      db.trainingEnrollment.deleteMany({ where: { trainingId: id } }),
      db.training.delete({ where: { id } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Training",
      entityId: id,
      detail: `Deleted training "${existing.title}" and all its enrollments`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
