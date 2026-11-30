// Department detail API — update + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { collectCompanySubtreeIds, getAccessContext, resolveCompanyScope } from "@/lib/guard";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const departmentUpdateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").optional(),
  nameMy: z.string().trim().transform((v) => v || null).nullable().optional(),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .transform((v) => v.toUpperCase())
    .optional(),
  description: z.string().trim().transform((v) => v || null).nullable().optional(),
  parentId: z.string().trim().transform((v) => v || null).nullable().optional(),
  companyId: z.string().trim().transform((v) => v || null).nullable().optional(),
  headId: z.string().trim().transform((v) => v || null).nullable().optional(),
  isActive: z.boolean().optional(),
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

// PUT /api/departments/:id — manage roles only (also used to deactivate via isActive=false)
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.department.findUnique({
    where: { id },
    select: { id: true, name: true, code: true, companyId: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = departmentUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Scoped admins may only update departments inside their own company subtree
  const ctx = await getAccessContext();
  if (ctx && !ctx.isSuperAdmin) {
    const scope = await resolveCompanyScope(ctx, null);
    if (scope.companyId) {
      const ids = await collectCompanySubtreeIds(scope.companyId);
      const targetCompanyId = data.companyId ?? existing.companyId;
      if (!targetCompanyId || !ids.includes(targetCompanyId)) {
        return NextResponse.json(
          { error: "You can only update departments within your own company" },
          { status: 403 }
        );
      }
    }
  }

  // Uniqueness excluding self
  const dupClauses: Array<{ name: string } | { code: string }> = [];
  if (data.name && data.name !== existing.name) dupClauses.push({ name: data.name });
  if (data.code && data.code !== existing.code) dupClauses.push({ code: data.code });
  if (dupClauses.length > 0) {
    const duplicate = await db.department.findFirst({
      where: { id: { not: id }, OR: dupClauses },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "Department name or code already exists" }, { status: 400 });
    }
  }

  // FK sanity checks
  if (data.parentId) {
    if (data.parentId === id) {
      return NextResponse.json({ error: "A department cannot be its own parent" }, { status: 400 });
    }
    const parent = await db.department.findUnique({ where: { id: data.parentId }, select: { id: true } });
    if (!parent) {
      return NextResponse.json({ error: "Parent department not found" }, { status: 400 });
    }
    // Walk up the ancestor chain from the chosen parent; reaching `id` means a cycle
    let cursor = data.parentId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      if (cursor === id) {
        return NextResponse.json(
          { error: "Invalid parent: this department is an ancestor of the selected parent" },
          { status: 400 }
        );
      }
      const step = await db.department.findUnique({ where: { id: cursor }, select: { parentId: true } });
      cursor = step?.parentId ?? "";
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
    const department = await db.department.update({
      where: { id },
      data,
      include: departmentInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Department",
      entityId: id,
      detail: `Updated department "${department.name}" (${department.code})`,
    });

    return NextResponse.json({ department });
  } catch (e) {
    return prismaErrorResponse(e, "Department name or code already exists");
  }
}

// DELETE /api/departments/:id — manage roles only; blocked when in use
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const department = await db.department.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      code: true,
      companyId: true,
      children: { select: { id: true } },
      _count: { select: { employees: true, positions: true } },
    },
  });
  if (!department) {
    return NextResponse.json({ error: "Department not found" }, { status: 404 });
  }

  // Scoped admins may only delete departments inside their own company subtree
  const ctx = await getAccessContext();
  if (ctx && !ctx.isSuperAdmin) {
    const scope = await resolveCompanyScope(ctx, null);
    if (scope.companyId) {
      const ids = await collectCompanySubtreeIds(scope.companyId);
      if (!department.companyId || !ids.includes(department.companyId)) {
        return NextResponse.json(
          { error: "You can only delete departments within your own company" },
          { status: 403 }
        );
      }
    }
  }

  if (department._count.employees > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${department._count.employees} employees are assigned` },
      { status: 400 }
    );
  }
  if (department.children.length > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${department.children.length} child department(s) exist under it` },
      { status: 400 }
    );
  }

  try {
    await db.department.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Department",
      entityId: id,
      detail: `Deleted department "${department.name}" (${department.code})`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e, "Department name or code already exists");
  }
}
