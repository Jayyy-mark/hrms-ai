// Holiday detail API — update + delete (management roles only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { yangonMidnightFromInput } from "@/lib/yangon-time";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const holidayUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").optional(),
  nameMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  date: z.string().trim().regex(YMD_REGEX, "Date must use YYYY-MM-DD format").optional(),
  isActive: z.boolean().optional(),
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: "A holiday already exists for this date" }, { status: 400 });
  }
  console.error("holidays api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// PATCH /api/holidays/:id — partial update (incl. isActive toggle)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.holiday.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!existing) {
    return NextResponse.json({ error: "Holiday not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = holidayUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  let date: Date | undefined;
  if (data.date) {
    const converted = yangonMidnightFromInput(data.date);
    if (!converted) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }
    const duplicate = await db.holiday.findUnique({ where: { date: converted }, select: { id: true } });
    if (duplicate && duplicate.id !== id) {
      return NextResponse.json({ error: "A holiday already exists for this date" }, { status: 400 });
    }
    date = converted;
  }

  try {
    const holiday = await db.holiday.update({
      where: { id },
      data: {
        name: data.name,
        nameMy: data.nameMy,
        date,
        isActive: data.isActive,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Holiday",
      entityId: id,
      detail: `Updated holiday "${holiday.name}"`,
    });

    return NextResponse.json({ holiday });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}

// DELETE /api/holidays/:id
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const holiday = await db.holiday.findUnique({ where: { id }, select: { id: true, name: true } });
  if (!holiday) {
    return NextResponse.json({ error: "Holiday not found" }, { status: 404 });
  }

  try {
    await db.holiday.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Holiday",
      entityId: id,
      detail: `Deleted holiday "${holiday.name}"`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e);
  }
}
