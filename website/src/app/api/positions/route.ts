// Positions API — list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { canViewModule } from "@/lib/permissions";
import { collectCompanySubtreeIds, getAccessContext, resolveCompanyScope } from "@/lib/guard";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const positionCreateSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters"),
  titleMy: z.string().trim().optional().nullable().transform((v) => v || null),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .transform((v) => v.toUpperCase()),
  level: z
    .number()
    .int("Level must be a whole number")
    .min(1, "Level must be between 1 and 5")
    .max(5, "Level must be between 1 and 5")
    .optional()
    .default(1),
  departmentId: z.string().trim().optional().nullable().transform((v) => v || null),
  isActive: z.boolean().optional().default(true),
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

// GET /api/positions — scoped to the caller's company (superadmin may pass ?companyId=)
export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canViewModule(ctx.role, "positions", ctx.permissions)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const scope = await resolveCompanyScope(ctx, req.nextUrl.searchParams.get("companyId"));
  const scopeWhere = scope.companyId
    ? { department: { companyId: { in: await collectCompanySubtreeIds(scope.companyId) } } }
    : {};

  const positions = await db.position.findMany({
    where: scopeWhere,
    orderBy: [{ level: "desc" }, { title: "asc" }],
    include: positionInclude,
  });

  return NextResponse.json({ positions, scope: { companyId: scope.companyId, isGroupWide: scope.isGroupWide } });
}

// POST /api/positions — manage roles only
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = positionCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Scoped admins may only create positions inside their own company's departments
  const ctx = await getAccessContext();
  if (ctx && !ctx.isSuperAdmin) {
    const scope = await resolveCompanyScope(ctx, null);
    if (scope.companyId) {
      const ids = await collectCompanySubtreeIds(scope.companyId);
      const dept = data.departmentId
        ? await db.department.findUnique({ where: { id: data.departmentId }, select: { companyId: true } })
        : null;
      if (!dept?.companyId || !ids.includes(dept.companyId)) {
        return NextResponse.json(
          { error: "You can only create positions within your own company" },
          { status: 403 }
        );
      }
    }
  }

  const duplicate = await db.position.findUnique({ where: { code: data.code }, select: { id: true } });
  if (duplicate) {
    return NextResponse.json({ error: "Position code already exists" }, { status: 400 });
  }

  if (data.departmentId) {
    const department = await db.department.findUnique({ where: { id: data.departmentId }, select: { id: true } });
    if (!department) {
      return NextResponse.json({ error: "Department not found" }, { status: 400 });
    }
  }

  try {
    const position = await db.position.create({
      data: {
        title: data.title,
        titleMy: data.titleMy,
        code: data.code,
        level: data.level,
        departmentId: data.departmentId,
        isActive: data.isActive,
      },
      include: positionInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Position",
      entityId: position.id,
      detail: `Created position "${position.title}" (${position.code}, L${position.level})`,
    });

    return NextResponse.json({ position }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "Position code already exists");
  }
}
