// Company detail API — update + delete (SUPER_ADMIN only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN"];

const companyUpdateSchema = z.object({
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
  isActive: z.boolean().optional(),
});

const companyInclude = {
  parent: { select: { id: true, name: true, code: true } },
  _count: { select: { departments: true, children: true } },
} as const;

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("companies api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

// PUT /api/companies/:id — manage roles only
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.company.findUnique({ where: { id }, select: { id: true, name: true, code: true } });
  if (!existing) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = companyUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Uniqueness excluding self
  const dupClauses: Array<{ name: string } | { code: string }> = [];
  if (data.name && data.name !== existing.name) dupClauses.push({ name: data.name });
  if (data.code && data.code !== existing.code) dupClauses.push({ code: data.code });
  if (dupClauses.length > 0) {
    const duplicate = await db.company.findFirst({
      where: { id: { not: id }, OR: dupClauses },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "Company name or code already exists" }, { status: 400 });
    }
  }

  // Parent FK checks (no self-parenting; no cycles via descendant check)
  if (data.parentId) {
    if (data.parentId === id) {
      return NextResponse.json({ error: "A company cannot be its own parent" }, { status: 400 });
    }
    const parent = await db.company.findUnique({ where: { id: data.parentId }, select: { id: true } });
    if (!parent) {
      return NextResponse.json({ error: "Parent company not found" }, { status: 400 });
    }
    // Walk up the ancestor chain from the chosen parent; reaching `id` means a cycle
    let cursor = data.parentId;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      if (cursor === id) {
        return NextResponse.json(
          { error: "Invalid parent: this company is an ancestor of the selected parent" },
          { status: 400 }
        );
      }
      const step = await db.company.findUnique({ where: { id: cursor }, select: { parentId: true } });
      cursor = step?.parentId ?? "";
    }
  }

  try {
    const company = await db.company.update({
      where: { id },
      data,
      include: companyInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Company",
      entityId: id,
      detail: `Updated company "${company.name}" (${company.code})`,
    });

    return NextResponse.json({ company });
  } catch (e) {
    return prismaErrorResponse(e, "Company name or code already exists");
  }
}

// DELETE /api/companies/:id — manage roles only; blocked when in use
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;
  const { id } = await params;

  const company = await db.company.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      code: true,
      children: { select: { id: true } },
      _count: { select: { departments: true } },
    },
  });
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  if (company._count.departments > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${company._count.departments} department(s) are assigned to it` },
      { status: 400 }
    );
  }
  if (company.children.length > 0) {
    return NextResponse.json(
      { error: `Cannot delete: ${company.children.length} subsidiary company(ies) exist under it` },
      { status: 400 }
    );
  }

  try {
    await db.company.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Company",
      entityId: id,
      detail: `Deleted company "${company.name}" (${company.code})`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    return prismaErrorResponse(e, "Company name or code already exists");
  }
}
