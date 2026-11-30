// Recruitment API — job openings: list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { departmentScopeWhere, requireApiAccess } from "@/lib/guard";

const JOB_OPENING_STATUSES = ["OPEN", "ON_HOLD", "CLOSED"] as const;

const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);
const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().trim().max(max).nullable());
const optionalId = z.preprocess(emptyToNull, z.string().trim().min(1).nullable());
const optionalMoney = z.preprocess(
  emptyToNull,
  z.coerce
    .number()
    .int("Salary must be a whole number of kyat")
    .min(0, "Salary cannot be negative")
    .nullable()
);

const openingCreateSchema = z.object({
  title: z.string().trim().min(2, "Job title must be at least 2 characters").max(150),
  departmentId: optionalId,
  description: optionalText(4000),
  requirements: optionalText(4000),
  openings: z.coerce
    .number()
    .int("Headcount must be a whole number")
    .min(1, "Openings must be at least 1")
    .max(999, "Openings must be 999 or less")
    .default(1),
  salaryMin: optionalMoney,
  salaryMax: optionalMoney,
  closingDate: z.preprocess(emptyToNull, z.coerce.date().nullable()),
  status: z.enum(JOB_OPENING_STATUSES).default("OPEN"),
});

const openingInclude = {
  department: { select: { id: true, name: true, nameMy: true } },
  _count: { select: { candidates: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/recruitment/openings — RBAC + 3-tier scoped
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "recruitment", "view");
  if (error) return error;

  const deptScope = await departmentScopeWhere(scope);
  const openings = await db.jobOpening.findMany({
    where: Object.keys(deptScope).length > 0 ? { department: deptScope } : undefined,
    orderBy: { createdAt: "desc" },
    include: openingInclude,
  });

  return NextResponse.json({ openings });
}

// POST /api/recruitment/openings — RBAC create permission
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "recruitment", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = openingCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.salaryMin != null && data.salaryMax != null && data.salaryMin > data.salaryMax) {
    return NextResponse.json({ error: "Minimum salary cannot exceed maximum salary" }, { status: 400 });
  }

  // FK sanity check for a clearer error than a raw P2003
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
    const opening = await db.jobOpening.create({
      data: {
        title: data.title,
        departmentId: data.departmentId,
        description: data.description,
        requirements: data.requirements,
        openings: data.openings,
        salaryMin: data.salaryMin,
        salaryMax: data.salaryMax,
        closingDate: data.closingDate,
        status: data.status,
      },
      include: openingInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "JobOpening",
      entityId: opening.id,
      detail: `Created job opening "${opening.title}" (${opening.openings} position(s))`,
    });

    return NextResponse.json({ opening }, { status: 201 });
  } catch (e) {
    console.error("recruitment openings api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
