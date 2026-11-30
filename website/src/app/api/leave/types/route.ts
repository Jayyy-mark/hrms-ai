import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit, requireAuth } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];
const DEFAULT_COLOR = "#20A070";
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

const createTypeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
  nameMy: z.string().trim().max(100, "Name is too long").nullish(),
  defaultDays: z
    .number({ message: "Default days must be a number" })
    .int("Default days must be a whole number")
    .positive("Default days must be greater than 0"),
  isPaid: z.boolean({ message: "isPaid must be true or false" }),
  requiresDocument: z.boolean({ message: "requiresDocument must be true or false" }),
  color: z.string().regex(HEX_COLOR, "Color must be a hex value like #20A070").optional(),
});

// GET /api/leave/types — active types for any authed user.
// `?includeInactive=true` returns every type, but only for managing roles
// (needed by the Leave Types admin table so inactive rows stay editable).
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth();
  if (error) return error;

  const includeInactive =
    req.nextUrl.searchParams.get("includeInactive") === "true" &&
    MANAGE_ROLES.includes(session.role);

  const types = await db.leaveType.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: { name: "asc" },
  });

  return NextResponse.json({ types });
}

// POST /api/leave/types — create a leave type (SUPER_ADMIN / ADMIN / HR).
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = createTypeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  try {
    const type = await db.leaveType.create({
      data: {
        name: parsed.data.name,
        nameMy: parsed.data.nameMy || null,
        defaultDays: parsed.data.defaultDays,
        isPaid: parsed.data.isPaid,
        requiresDocument: parsed.data.requiresDocument,
        color: parsed.data.color ?? DEFAULT_COLOR,
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "LeaveType",
      entityId: type.id,
      detail: `Created leave type "${type.name}" (${type.defaultDays} days/year)`,
    });

    return NextResponse.json({ type }, { status: 201 });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "P2002") {
      return NextResponse.json(
        { error: "A leave type with this name already exists" },
        { status: 400 }
      );
    }
    console.error("POST /api/leave/types failed", e);
    return NextResponse.json({ error: "Failed to create leave type" }, { status: 500 });
  }
}
