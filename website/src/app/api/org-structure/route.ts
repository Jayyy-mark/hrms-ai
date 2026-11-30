import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { collectCompanySubtreeIds, getAccessContext, resolveCompanyScope } from "@/lib/guard";

// ── GET /api/org-structure — minimal department/position lists for selects (scoped) ──
export async function GET() {
  const { error } = await requireAuth();
  if (error) return error;

  const ctx = await getAccessContext();
  const scopeWhere = ctx
    ? await departmentWhereFor(ctx, null)
    : {};

  try {
    const [departments, positions] = await Promise.all([
      db.department.findMany({
        where: scopeWhere,
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      db.position.findMany({
        select: { id: true, title: true, departmentId: true },
        orderBy: { title: "asc" },
      }),
    ]);
    return NextResponse.json({ departments, positions });
  } catch (e) {
    console.error("GET /api/org-structure failed", e);
    return NextResponse.json(
      { error: "Failed to load organization structure" },
      { status: 500 }
    );
  }
}

async function departmentWhereFor(
  ctx: NonNullable<Awaited<ReturnType<typeof getAccessContext>>>,
  _requested: string | null
): Promise<Record<string, unknown>> {
  const scope = await resolveCompanyScope(ctx, _requested);
  if (!scope.companyId) return {};
  const ids = await collectCompanySubtreeIds(scope.companyId);
  return { companyId: { in: ids } };
}
