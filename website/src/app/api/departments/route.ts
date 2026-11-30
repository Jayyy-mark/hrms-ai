// Departments API — list + create (scoped to the caller's company)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { canViewModule } from "@/lib/permissions";
import { collectCompanySubtreeIds, departmentScopeWhere, getAccessContext, resolveCompanyScope } from "@/lib/guard";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const departmentCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  nameMy: z.string().trim().optional().nullable().transform((v) => v || null),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().optional().nullable().transform((v) => v || null),
  parentId: z.string().trim().optional().nullable().transform((v) => v || null),
  companyId: z.string().trim().optional().nullable().transform((v) => v || null),
  headId: z.string().trim().optional().nullable().transform((v) => v || null),
  isActive: z.boolean().optional().default(true),
});

const departmentInclude = {
  head: {
    select: { id: true, firstName: true, lastName: true, fullNameMy: true, employeeNo: true },
  },
  parent: { select: { id: true, name: true } },
  company: { select: { id: true, name: true, code: true } },
  _count: { select: { employees: true, positions: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("departments api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// GET /api/departments — scoped to the caller's company (superadmin may pass ?companyId=)
export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!canViewModule(ctx.role, "departments", ctx.permissions)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const scope = await resolveCompanyScope(ctx, req.nextUrl.searchParams.get("companyId"));
  const scopeWhere = await departmentScopeWhere(scope);

  const departments = await db.department.findMany({
    where: scopeWhere,
    orderBy: { name: "asc" },
    include: departmentInclude,
  });

  return NextResponse.json({ departments, scope: { companyId: scope.companyId, isGroupWide: scope.isGroupWide } });
}

// POST /api/departments — manage roles only
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = departmentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Scoped admins may only create departments inside their own company subtree
  const ctx = await getAccessContext();
  if (ctx && !ctx.isSuperAdmin) {
    const scope = await resolveCompanyScope(ctx, null);
    if (scope.companyId) {
      const ids = await collectCompanySubtreeIds(scope.companyId);
      if (!data.companyId || !ids.includes(data.companyId)) {
        return NextResponse.json(
          { error: "You can only create departments within your own company" },
          { status: 403 }
        );
      }
    }
  }

  // Friendly unique checks (name + code are @unique in the schema)
  const duplicate = await db.department.findFirst({
    where: { OR: [{ name: data.name }, { code: data.code }] },
    select: { id: true, name: true, code: true },
  });
  if (duplicate) {
    return NextResponse.json({ error: "Department name or code already exists" }, { status: 400 });
  }

  // FK sanity checks for clearer errors than a raw P2003
  if (data.parentId) {
    const parent = await db.department.findUnique({ where: { id: data.parentId }, select: { id: true } });
    if (!parent) {
      return NextResponse.json({ error: "Parent department not found" }, { status: 400 });
    }
  }
  if (data.headId) {
    const head = await db.employee.findUnique({ where: { id: data.headId }, select: { id: true } });
    if (!head) {
      return NextResponse.json({ error: "Department head not found" }, { status: 400 });
    }
  }
  if (data.companyId) {
    const company = await db.company.findUnique({ where: { id: data.companyId }, select: { id: true } });
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 400 });
    }
  }

  try {
    const department = await db.department.create({
      data: {
        name: data.name,
        nameMy: data.nameMy,
        code: data.code,
        description: data.description,
        parentId: data.parentId,
        companyId: data.companyId,
        headId: data.headId,
        isActive: data.isActive,
      },
      include: departmentInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Department",
      entityId: department.id,
      detail: `Created department "${department.name}" (${department.code})`,
    });

    return NextResponse.json({ department }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "Department name or code already exists");
  }
}
