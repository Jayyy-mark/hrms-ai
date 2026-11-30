// Performance reviews API — list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { employeeRelationScopeWhere, employeeScopeWhere, requireApiAccess } from "@/lib/guard";

const personSelect = {
  select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
} as const;

// Rating: 1.0 – 5.0 in 0.1 steps (tolerance for float noise like 4.3 * 10)
const ratingSchema = z
  .number()
  .min(1, "Rating must be at least 1")
  .max(5, "Rating cannot exceed 5")
  .refine((v) => Math.abs(v * 10 - Math.round(v * 10)) < 1e-6, {
    message: "Rating must be in 0.1 steps (e.g. 4.3)",
  });

const optionalText = z
  .string()
  .trim()
  .max(2000, "Text is too long")
  .optional()
  .nullable()
  .transform((v) => v || null);

const reviewCreateSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee is required"),
  reviewerId: z.string().trim().min(1, "Reviewer is required"),
  period: z
    .string()
    .trim()
    .min(1, "Review period is required")
    .max(20, "Review period is too long"),
  rating: ratingSchema,
  strengths: optionalText,
  improvements: optionalText,
  goals: optionalText,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("performance api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// GET /api/performance?employeeId=… — RBAC + 3-tier scoped
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "performance", "view");
  if (error) return error;

  const employeeId = req.nextUrl.searchParams.get("employeeId");
  const reviews = await db.performanceReview.findMany({
    where: {
      ...employeeRelationScopeWhere(scope),
      ...(employeeId ? { employeeId } : {}),
    },
    orderBy: { createdAt: "desc" },
    include: { employee: personSelect, reviewer: personSelect },
  });

  return NextResponse.json({ reviews });
}

// POST /api/performance — RBAC create + scope check
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "performance", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = reviewCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // FK + scope sanity checks
  const empScope = employeeScopeWhere(scope);
  const [employee, reviewer] = await Promise.all([
    db.employee.findFirst({ where: { id: data.employeeId, isDeleted: false, ...empScope }, select: { id: true } }),
    db.employee.findFirst({ where: { id: data.reviewerId, isDeleted: false }, select: { id: true } }),
  ]);
  if (!employee) {
    return NextResponse.json({ error: "Employee not found in your scope" }, { status: 400 });
  }
  if (!reviewer) {
    return NextResponse.json({ error: "Reviewer not found" }, { status: 400 });
  }

  try {
    const review = await db.performanceReview.create({
      data: {
        employeeId: data.employeeId,
        reviewerId: data.reviewerId,
        period: data.period,
        rating: data.rating,
        strengths: data.strengths,
        improvements: data.improvements,
        goals: data.goals,
        status: "DRAFT",
      },
      include: { employee: personSelect, reviewer: personSelect },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "PerformanceReview",
      entityId: review.id,
      detail: `Created ${data.period} review for employee ${review.employee.firstName} ${review.employee.lastName}`,
    });

    return NextResponse.json({ review }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "This review already exists");
  }
}
