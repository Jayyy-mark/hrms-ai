// Position detail API — update + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const positionUpdateSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").optional(),
  titleMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .transform((v) => v.toUpperCase())
    .optional(),
  level: z
    .number()
    .int("Level must be a whole number")
    .min(1, "Level must be between 1 and 5")
    .max(5, "Level must be between 1 and 5")
    .optional(),
  departmentId: z.string().trim().transform((v) => v || null).nullable().optional(),
  isActive: z.boolean().optional(),
});

const positionInclude = {
  department: { select: { id: true, name: true } },
  _count: { select: { employees: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("positions api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// PUT /api/positions/:id — manage roles only
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.position.findUnique({ where: { id }, select: { id: true, title: true, code: true } });
  if (!existing) {
    return NextResponse.json({ error: "Position not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = positionUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  if (data.code && data.code !== existing.code) {
    const duplicate = await db.position.findFirst({
      where: { id: { not: id }, code: data.code },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "Position code already exists" }, { status: 400 });
    }
  }

  if (data.departmentId) {
    const department = await db.department.findUnique({ where: { id: data.departmentId }, select: { id: true } });
    if (!department) {
      return NextResponse.json({ error: "Department not found" }, { status: 400 });
    }
  }

  try {
    const position = await db.position.update({
      where: { id },
      data,
      include: positionInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Position",
      entityId: id,
      detail: `Updated position "${position.title}" (${position.code})`,
    });

    return NextResponse.json({ position });
  } catch (e) {
    return prismaErrorResponse(e, "Position code already exists");
  }
}

// DELETE /api/positions/:id — manage roles only; blocked when employees hold it
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const position = await db.position.findUnique({
    where: { id },
    select: { id: true, title: true, code: true, _count: { select: { employees: true } } },
  });
  if (!position) {
    return NextResponse.json({ error: "Position not found" }, { status: 404 });
  }

  if (position._count.employees > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${position._count.employees} employee(s) hold this position` },
      { status: 400 }
    );
  }

  try {
    await db.position.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Position",
      entityId: id,
      detail: `Deleted position "${position.title}" (${position.code})`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e, "Position code already exists");
  }
}
