// Recruitment API — job opening detail: update + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const JOB_OPENING_STATUSES = ["OPEN", "ON_HOLD", "CLOSED"] as const;

// PATCH keeps absent keys absent (undefined passes through) so partial updates work.
const emptyToNullKeepUndef = (v: unknown) => (v === "" ? null : v);
const optionalTextU = (max: number) =>
  z.preprocess(emptyToNullKeepUndef, z.string().trim().max(max).nullable().optional());
const optionalIdU = z.preprocess(emptyToNullKeepUndef, z.string().trim().min(1).nullable().optional());
const optionalMoneyU = z.preprocess(
  emptyToNullKeepUndef,
  z.coerce
    .number()
    .int("Salary must be a whole number of kyat")
    .min(0, "Salary cannot be negative")
    .nullable()
    .optional()
);

const openingUpdateSchema = z.object({
  title: z.string().trim().min(2, "Job title must be at least 2 characters").max(150).optional(),
  departmentId: optionalIdU,
  description: optionalTextU(4000),
  requirements: optionalTextU(4000),
  openings: z.coerce
    .number()
    .int("Headcount must be a whole number")
    .min(1, "Openings must be at least 1")
    .max(999, "Openings must be 999 or less")
    .optional(),
  salaryMin: optionalMoneyU,
  salaryMax: optionalMoneyU,
  closingDate: z.preprocess(emptyToNullKeepUndef, z.coerce.date().nullable().optional()),
  status: z.enum(JOB_OPENING_STATUSES).optional(),
});

const openingInclude = {
  department: { select: { id: true, name: true, nameMy: true } },
  _count: { select: { candidates: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// PATCH /api/recruitment/openings/:id — manage roles only (edit fields + status OPEN|ON_HOLD|CLOSED)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.jobOpening.findUnique({
    where: { id },
    select: { id: true, title: true, salaryMin: true, salaryMax: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Job opening not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = openingUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Salary sanity across the merged (existing + incoming) values
  const nextMin = data.salaryMin !== undefined ? data.salaryMin : existing.salaryMin;
  const nextMax = data.salaryMax !== undefined ? data.salaryMax : existing.salaryMax;
  if (nextMin != null && nextMax != null && nextMin > nextMax) {
    return NextResponse.json({ error: "Minimum salary cannot exceed maximum salary" }, { status: 400 });
  }

  // FK sanity check
  if (data.departmentId) {
    const department = await db.department.findUnique({
      where: { id: data.departmentId },
      select: { id: true },
    });
    if (!department) {
      return NextResponse.json({ error: "Department not found" }, { status: 400 });
    }
  }

  try {
    const opening = await db.jobOpening.update({
      where: { id },
      data,
      include: openingInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "JobOpening",
      entityId: id,
      detail: `Updated job opening "${opening.title}" (status: ${opening.status})`,
    });

    return NextResponse.json({ opening });
  } catch (e) {
    console.error("recruitment openings api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/recruitment/openings/:id — manage roles only; blocked when candidates exist
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const opening = await db.jobOpening.findUnique({
    where: { id },
    select: { id: true, title: true, _count: { select: { candidates: true } } },
  });
  if (!opening) {
    return NextResponse.json({ error: "Job opening not found" }, { status: 404 });
  }

  if (opening._count.candidates > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${opening._count.candidates} candidate(s) are linked to this job opening` },
      { status: 400 }
    );
  }

  try {
    await db.jobOpening.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "JobOpening",
      entityId: id,
      detail: `Deleted job opening "${opening.title}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("recruitment openings api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
