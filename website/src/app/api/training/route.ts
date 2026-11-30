// Training API — list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";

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

const trainingCreateSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(120, "Title is too long"),
  titleMy: optionalText,
  description: optionalText,
  instructorId: z.string().trim().optional().nullable().transform((v) => v || null),
  startDate: z.coerce.date({ message: "Start date is required" }),
  endDate: z.coerce.date({ message: "End date is required" }),
  location: optionalText,
  capacity: z.coerce
    .number()
    .int("Capacity must be a whole number")
    .min(1, "Capacity must be at least 1")
    .max(10000, "Capacity is too large"),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("training api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// GET /api/training — list trainings, company scoped
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "training", "view");
  if (error) return error;

  const trainings = await db.training.findMany({
    where: companyEntityScopeWhere(scope),
    orderBy: { startDate: "desc" },
    include: trainingInclude,
  });

  return NextResponse.json({ trainings });
}

// POST /api/training — RBAC create permission + tags companyId
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "training", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = trainingCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.endDate.getTime() < data.startDate.getTime()) {
    return NextResponse.json({ error: "End date must be on or after the start date" }, { status: 400 });
  }

  // FK sanity check for instructor (User id)
  if (data.instructorId) {
    const instructor = await db.user.findUnique({
      where: { id: data.instructorId },
      select: { id: true, isActive: true },
    });
    if (!instructor || !instructor.isActive) {
      return NextResponse.json({ error: "Instructor not found" }, { status: 400 });
    }
  }

  try {
    const training = await db.training.create({
      data: {
        title: data.title,
        titleMy: data.titleMy,
        description: data.description,
        instructorId: data.instructorId,
        companyId: scope.companyId ?? ctx.companyId,
        startDate: data.startDate,
        endDate: data.endDate,
        location: data.location,
        capacity: data.capacity,
        status: "PLANNED",
      },
      include: trainingInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Training",
      entityId: training.id,
      detail: `Created training "${training.title}" (${data.startDate.toISOString().slice(0, 10)})`,
    });

    return NextResponse.json({ training }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "This training already exists");
  }
}
