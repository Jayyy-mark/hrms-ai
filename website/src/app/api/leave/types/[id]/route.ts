import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit, requireAuth } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const updateTypeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name is too long").optional(),
  nameMy: z.string().trim().max(100, "Name is too long").nullish(),
  defaultDays: z
    .number({ message: "Default days must be a number" })
    .int("Default days must be a whole number")
    .positive("Default days must be greater than 0")
    .optional(),
  isPaid: z.boolean().optional(),
  requiresDocument: z.boolean().optional(),
  color: z.string().regex(HEX_COLOR, "Color must be a hex value like #20A070").optional(),
  isActive: z.boolean().optional(),
});

type RouteParams = { params: Promise<{ id: string }> };

// PUT /api/leave/types/[id] — update fields / toggle active (SUPER_ADMIN / ADMIN / HR).
export async function PUT(req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = updateTypeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  const data: {
    name?: string;
    nameMy?: string | null;
    defaultDays?: number;
    isPaid?: boolean;
    requiresDocument?: boolean;
    color?: string;
    isActive?: boolean;
  } = {};
  if (parsed.data.name !== undefined) data.name = parsed.data.name;
  if (parsed.data.nameMy !== undefined) data.nameMy = parsed.data.nameMy || null;
  if (parsed.data.defaultDays !== undefined) data.defaultDays = parsed.data.defaultDays;
  if (parsed.data.isPaid !== undefined) data.isPaid = parsed.data.isPaid;
  if (parsed.data.requiresDocument !== undefined) data.requiresDocument = parsed.data.requiresDocument;
  if (parsed.data.color !== undefined) data.color = parsed.data.color;
  if (parsed.data.isActive !== undefined) data.isActive = parsed.data.isActive;

  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  try {
    const type = await db.leaveType.update({ where: { id }, data });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "LeaveType",
      entityId: type.id,
      detail: `Updated leave type "${type.name}"`,
    });

    return NextResponse.json({ type });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "A leave type with this name already exists" },
        { status: 400 }
      );
    }
    if (code === "P2025") {
      return NextResponse.json({ error: "Leave type not found" }, { status: 404 });
    }
    console.error("PUT /api/leave/types/[id] failed", e);
    return NextResponse.json({ error: "Failed to update leave type" }, { status: 500 });
  }
}

// DELETE /api/leave/types/[id] — blocked while referenced by leave requests.
export async function DELETE(_req: NextRequest, { params }: RouteParams) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const { id } = await params;

  const type = await db.leaveType.findUnique({
    where: { id },
    include: { _count: { select: { leaveRequests: true } } },
  });
  if (!type) {
    return NextResponse.json({ error: "Leave type not found" }, { status: 404 });
  }

  if (type._count.leaveRequests > 0) {
    return NextResponse.json(
      { error: `In use by ${type._count.leaveRequests} requests` },
      { status: 400 }
    );
  }

  // No requests reference it — safe to remove. Balance rows are deleted too,
  // otherwise the required relation would block the delete (P2003).
  await db.leaveBalance.deleteMany({ where: { leaveTypeId: id } });
  await db.leaveType.delete({ where: { id } });

  await logAudit({
    userId: session.userId,
    userName: session.name,
    action: "DELETE",
    entity: "LeaveType",
    entityId: id,
    detail: `Deleted leave type "${type.name}"`,
  });

  return NextResponse.json({ ok: true });
}
