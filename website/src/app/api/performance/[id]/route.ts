// Performance review detail API — edit (DRAFT only) + workflow transitions + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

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

const reviewPatchSchema = z.object({
  action: z.enum(["SUBMIT", "ACKNOWLEDGE"], { message: "Invalid action" }).optional(),
  employeeId: z.string().trim().min(1, "Employee is required").optional(),
  reviewerId: z.string().trim().min(1, "Reviewer is required").optional(),
  period: z.string().trim().min(1, "Review period is required").max(20, "Review period is too long").optional(),
  rating: ratingSchema.optional(),
  strengths: optionalText,
  improvements: optionalText,
  goals: optionalText,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2025") {
    return NextResponse.json({ error: "Review not found" }, { status: 404 });
  }
  console.error("performance api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type RouteParams = { params: Promise<{ id: string }> };

// PATCH /api/performance/:id — manage roles only.
//  - {action:"SUBMIT"}: DRAFT → SUBMITTED
//  - {action:"ACKNOWLEDGE"}: SUBMITTED → ACKNOWLEDGED
//  - otherwise: field edit, allowed while DRAFT only
export async function PATCH(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.performanceReview.findUnique({
    where: { id },
    include: { employee: personSelect },
  });
  if (!existing) {
    return NextResponse.json({ error: "Review not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = reviewPatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;
  const employeeName = `${existing.employee.firstName} ${existing.employee.lastName}`.trim();

  // ── Workflow transitions ──
  if (data.action === "SUBMIT") {
    if (existing.status !== "DRAFT") {
      return NextResponse.json({ error: "Only draft reviews can be submitted" }, { status: 400 });
    }
    try {
      const review = await db.performanceReview.update({
        where: { id },
        data: { status: "SUBMITTED" },
        include: { employee: personSelect, reviewer: personSelect },
      });
      await logAudit({
        userId: session.userId,
        userName: session.name,
        action: "SUBMIT",
        entity: "PerformanceReview",
        entityId: id,
        detail: `Submitted ${existing.period} review for ${employeeName}`,
      });
      return NextResponse.json({ review });
    } catch (e) {
      return prismaErrorResponse(e);
    }
  }

  if (data.action === "ACKNOWLEDGE") {
    if (existing.status !== "SUBMITTED") {
      return NextResponse.json({ error: "Only submitted reviews can be acknowledged" }, { status: 400 });
    }
    try {
      const review = await db.performanceReview.update({
        where: { id },
        data: { status: "ACKNOWLEDGED" },
        include: { employee: personSelect, reviewer: personSelect },
      });
      await logAudit({
        userId: session.userId,
        userName: session.name,
        action: "ACKNOWLEDGE",
        entity: "PerformanceReview",
        entityId: id,
        detail: `Acknowledged ${existing.period} review for ${employeeName}`,
      });
      return NextResponse.json({ review });
    } catch (e) {
      return prismaErrorResponse(e);
    }
  }

  // ── Field edit (DRAFT only) ──
  if (existing.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft reviews can be edited" }, { status: 400 });
  }

  const updateData: {
    employeeId?: string;
    reviewerId?: string;
    period?: string;
    rating?: number;
    strengths?: string | null;
    improvements?: string | null;
    goals?: string | null;
  } = {};
  if (data.employeeId !== undefined) updateData.employeeId = data.employeeId;
  if (data.reviewerId !== undefined) updateData.reviewerId = data.reviewerId;
  if (data.period !== undefined) updateData.period = data.period;
  if (data.rating !== undefined) updateData.rating = data.rating;
  if (data.strengths !== undefined) updateData.strengths = data.strengths;
  if (data.improvements !== undefined) updateData.improvements = data.improvements;
  if (data.goals !== undefined) updateData.goals = data.goals;

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  // FK sanity checks
  if (updateData.employeeId && updateData.employeeId !== existing.employeeId) {
    const employee = await db.employee.findUnique({
      where: { id: updateData.employeeId },
      select: { id: true, isDeleted: true },
    });
    if (!employee || employee.isDeleted) {
      return NextResponse.json({ error: "Employee not found" }, { status: 400 });
    }
  }
  if (updateData.reviewerId && updateData.reviewerId !== existing.reviewerId) {
    const reviewer = await db.employee.findUnique({
      where: { id: updateData.reviewerId },
      select: { id: true, isDeleted: true },
    });
    if (!reviewer || reviewer.isDeleted) {
      return NextResponse.json({ error: "Reviewer not found" }, { status: 400 });
    }
  }

  try {
    const review = await db.performanceReview.update({
      where: { id },
      data: updateData,
      include: { employee: personSelect, reviewer: personSelect },
    });
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "PerformanceReview",
      entityId: id,
      detail: `Updated draft ${existing.period} review for ${employeeName}`,
    });
    return NextResponse.json({ review });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}

// DELETE /api/performance/:id — manage roles only; DRAFT reviews only
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.performanceReview.findUnique({
    where: { id },
    include: { employee: personSelect },
  });
  if (!existing) {
    return NextResponse.json({ error: "Review not found" }, { status: 404 });
  }
  if (existing.status !== "DRAFT") {
    return NextResponse.json({ error: "Only draft reviews can be deleted" }, { status: 400 });
  }

  try {
    await db.performanceReview.delete({ where: { id } });
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "PerformanceReview",
      entityId: id,
      detail: `Deleted draft ${existing.period} review for ${existing.employee.firstName} ${existing.employee.lastName}`,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
