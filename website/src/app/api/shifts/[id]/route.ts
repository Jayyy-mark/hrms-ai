// Shift detail API — update + delete (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { parseHHMM } from "@/lib/yangon-time";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const TIME_REGEX = /^\d{2}:\d{2}$/;
const COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

const shiftUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").optional(),
  nameMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  startTime: z.string().trim().regex(TIME_REGEX, "Start time must use HH:MM format").optional(),
  endTime: z.string().trim().regex(TIME_REGEX, "End time must use HH:MM format").optional(),
  breakMinutes: z.number().int().min(0, "Break minutes cannot be negative").optional(),
  graceMinutes: z.number().int().min(0, "Grace minutes cannot be negative").optional(),
  color: z.string().trim().regex(COLOR_REGEX, "Color must be a hex value like #20A070").optional(),
  isActive: z.boolean().optional(),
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

// PATCH /api/shifts/:id — partial update (incl. isActive toggle)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.shift.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) {
    return NextResponse.json({ error: "Shift not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = shiftUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.startTime && parseHHMM(data.startTime) === null) {
    return NextResponse.json({ error: "Start time must be a valid time (HH:MM)" }, { status: 400 });
  }
  if (data.endTime && parseHHMM(data.endTime) === null) {
    return NextResponse.json({ error: "End time must be a valid time (HH:MM)" }, { status: 400 });
  }

  // Uniqueness excluding self (name is @unique in the schema)
  if (data.name && data.name !== existing.name) {
    const duplicate = await db.shift.findFirst({
      where: { id: { not: id }, name: data.name },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "A shift with this name already exists" }, { status: 400 });
    }
  }

  try {
    const shift = await db.shift.update({
      where: { id },
      data,
      include: shiftInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Shift",
      entityId: id,
      detail: `Updated shift "${shift.name}" (${shift.startTime}–${shift.endTime})`,
    });

    return NextResponse.json({ shift });
  } catch (e) {
    return prismaErrorResponse(e, "A shift with this name already exists");
  }
}

// DELETE /api/shifts/:id — blocked while assignments reference the shift
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const shift = await db.shift.findUnique({
    where: { id },
    select: { id: true, name: true, _count: { select: { assignments: true } } },
  });
  if (!shift) {
    return NextResponse.json({ error: "Shift not found" }, { status: 404 });
  }

  if (shift._count.assignments > 0) {
    return NextResponse.json(
      { error: "Shift has assignments; deactivate instead" },
      { status: 400 }
    );
  }

  try {
    await db.shift.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Shift",
      entityId: id,
      detail: `Deleted shift "${shift.name}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e, "A shift with this name already exists");
  }
}
