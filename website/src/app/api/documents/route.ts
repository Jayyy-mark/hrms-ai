// Documents API — list + create (file itself is uploaded first via POST /api/upload)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { containsText, db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import {
  companyEntityScopeWhere,
  employeeScopeWhere,
  requireApiAccess,
} from "@/lib/guard";

const DOCUMENT_CATEGORIES = ["CONTRACT", "ID", "CERTIFICATE", "POLICY", "OTHER"] as const;

const documentInclude = {
  employee: {
    select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
  },
} as const;

// Optional "YYYY-MM-DD" (or ISO) date string -> Date | null
const dateField = z
  .string()
  .trim()
  .refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Invalid date")
  .transform((v) => (v === "" ? null : new Date(v)))
  .nullable()
  .optional();

const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .optional();

const documentCreateSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  category: z.enum(DOCUMENT_CATEGORIES).default("OTHER"),
  employeeId: optionalText,
  fileUrl: z.string().trim().min(1, "File is required"),
  fileType: optionalText,
  fileSize: z.number().int().nonnegative().nullable().optional(),
  expiresAt: dateField,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// GET /api/documents?category=&employeeId=&q=&companyId= — newest first (RBAC + 3-tier scoped)
export async function GET(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "documents", "view");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const category = sp.get("category");
  const employeeId = sp.get("employeeId");
  const q = sp.get("q");

  const docScope = companyEntityScopeWhere(scope, {
    includeEmployeeRelation: true,
    includeDepartmentId: true,
  }) as Prisma.DocumentFileWhereInput;

  const where: Prisma.DocumentFileWhereInput = { isDeleted: false, ...docScope };

  if (category && (DOCUMENT_CATEGORIES as readonly string[]).includes(category)) {
    where.category = category;
  }
  if (employeeId) {
    where.employeeId = employeeId;
  }
  const term = q?.trim();
  if (term) {
    where.title = containsText(term);
  }

  // EMPLOYEE scope: own documents + company-wide policies in their company
  if (ctx.role === "EMPLOYEE") {
    if (!ctx.employeeId) return NextResponse.json({ documents: [] });
    where.OR = [
      { employeeId: ctx.employeeId },
      ...(scope.companyIds && scope.companyIds.length > 0
        ? [{ employeeId: null, category: "POLICY", companyId: { in: scope.companyIds } }]
        : []),
    ];
  }

  const documents = await db.documentFile.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: documentInclude,
  });

  return NextResponse.json({ documents });
}

// POST /api/documents — RBAC create permission; tags companyId & departmentId automatically
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "documents", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = documentCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  let resolvedCompanyId: string | null = scope.companyId ?? ctx.companyId;
  let resolvedDepartmentId: string | null = ctx.departmentId;

  if (data.employeeId) {
    const empScope = employeeScopeWhere(scope) as Prisma.EmployeeWhereInput;
    const employee = await db.employee.findFirst({
      where: { id: data.employeeId, isDeleted: false, ...empScope },
      select: { id: true, departmentId: true, department: { select: { companyId: true } } },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found in your scope" }, { status: 400 });
    }
    resolvedCompanyId = employee.department?.companyId ?? resolvedCompanyId;
    resolvedDepartmentId = employee.departmentId ?? resolvedDepartmentId;
  }

  try {
    const document = await db.documentFile.create({
      data: {
        title: data.title,
        category: data.category,
        employeeId: data.employeeId ?? null,
        companyId: resolvedCompanyId,
        departmentId: resolvedDepartmentId,
        fileUrl: data.fileUrl,
        fileType: data.fileType ?? null,
        fileSize: data.fileSize ?? null,
        expiresAt: data.expiresAt ?? null,
        uploadedBy: session.userId,
      },
      include: documentInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "DocumentFile",
      entityId: document.id,
      detail: `Uploaded document "${document.title}" (${document.category})`,
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (e) {
    console.error("documents api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
