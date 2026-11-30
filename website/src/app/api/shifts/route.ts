// Shifts API — list + create (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";
import { parseHHMM } from "@/lib/yangon-time";

const TIME_REGEX = /^\d{2}:\d{2}$/;
const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const shiftCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  nameMy: z.string().trim().optional().nullable().transform((v) => v || null),
  startTime: z.string().trim().regex(TIME_REGEX, "Start time must use HH:MM format"),
  endTime: z.string().trim().regex(TIME_REGEX, "End time must use HH:MM format"),
  breakMinutes: z
    .number()
    .int()
    .min(0, "Break minutes cannot be negative")
    .optional()
    .default(60),
  graceMinutes: z
    .number()
    .int()
    .min(0, "Grace minutes cannot be negative")
    .optional()
    .default(15),
  color: z
    .string()
    .trim()
    .regex(COLOR_REGEX, "Color must be a hex value like #20A070")
    .optional()
    .default("#20A070"),
  isActive: z.boolean().optional().default(true),
});

const shiftInclude = {
  _count: { select: { assignments: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("shifts api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// GET /api/shifts — company-scoped shifts with assignment counts
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "shifts", "view");
  if (error) return error;

  const shifts = await db.shift.findMany({
    where: companyEntityScopeWhere(scope),
    orderBy: { name: "asc" },
    include: shiftInclude,
  });

  return NextResponse.json({ shifts });
}

// POST /api/shifts — create a shift
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "shifts", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = shiftCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Sanity-check the clock values (the regex alone would allow "99:99")
  if (parseHHMM(data.startTime) === null) {
    return NextResponse.json({ error: "Start time must be a valid time (HH:MM)" }, { status: 400 });
  }
  if (parseHHMM(data.endTime) === null) {
    return NextResponse.json({ error: "End time must be a valid time (HH:MM)" }, { status: 400 });
  }

  const duplicate = await db.shift.findUnique({ where: { name: data.name }, select: { id: true } });
  if (duplicate) {
    return NextResponse.json({ error: "A shift with this name already exists" }, { status: 400 });
  }

  try {
    const shift = await db.shift.create({
      data: {
        name: data.name,
        nameMy: data.nameMy,
        startTime: data.startTime,
        endTime: data.endTime,
        breakMinutes: data.breakMinutes,
        graceMinutes: data.graceMinutes,
        color: data.color,
        isActive: data.isActive,
        companyId: scope.companyId ?? ctx.companyId,
      },
      include: shiftInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Shift",
      entityId: shift.id,
      detail: `Created shift "${shift.name}" (${shift.startTime}–${shift.endTime})`,
    });

    return NextResponse.json({ shift }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "A shift with this name already exists");
  }
}
