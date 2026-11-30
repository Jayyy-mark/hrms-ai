// Companies API — list (scoped) + create (SUPER_ADMIN only)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import { canViewModule } from "@/lib/permissions";
import { companyScopeWhere, getAccessContext, resolveCompanyScope } from "@/lib/guard";

const MANAGE_ROLES = ["SUPER_ADMIN"];

const companyCreateSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  nameMy: z.string().trim().optional().nullable().transform((v) => v || null),
  code: z
    .string()
    .trim()
    .min(1, "Code is required")
    .transform((v) => v.toUpperCase()),
  description: z.string().trim().optional().nullable().transform((v) => v || null),
  parentId: z.string().trim().optional().nullable().transform((v) => v || null),
  isActive: z.boolean().optional().default(true),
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

// GET /api/companies — scoped list (superadmin may pass ?companyId=)
// Readable also for departments viewers: the org chart needs company names/codes.
export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const allowed =
    canViewModule(ctx.role, "companies", ctx.permissions) ||
    canViewModule(ctx.role, "departments", ctx.permissions);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const scope = await resolveCompanyScope(ctx, req.nextUrl.searchParams.get("companyId"));
  const scopeWhere = await companyScopeWhere(scope);

  const companies = await db.company.findMany({
    where: scopeWhere,
    orderBy: { name: "asc" },
    include: companyInclude,
  });

  return NextResponse.json({ companies, scope: { companyId: scope.companyId, isGroupWide: scope.isGroupWide } });
}

// POST /api/companies — manage roles only
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = companyCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const duplicate = await db.company.findFirst({
    where: { OR: [{ name: data.name }, { code: data.code }] },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json({ error: "Company name or code already exists" }, { status: 400 });
  }

  if (data.parentId) {
    const parent = await db.company.findUnique({ where: { id: data.parentId }, select: { id: true } });
    if (!parent) {
      return NextResponse.json({ error: "Parent company not found" }, { status: 400 });
    }
  }

  try {
    const company = await db.company.create({
      data: {
        name: data.name,
        nameMy: data.nameMy,
        code: data.code,
        description: data.description,
        parentId: data.parentId,
        isActive: data.isActive,
      },
      include: companyInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Company",
      entityId: company.id,
      detail: `Created company "${company.name}" (${company.code})`,
    });

    return NextResponse.json({ company }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, "Company name or code already exists");
  }
}
