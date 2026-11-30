import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { containsText, db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import {
  departmentScopeWhere,
  employeeScopeWhere,
  requireApiAccess,
} from "@/lib/guard";
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  GENDERS,
  MARITAL_STATUSES,
} from "@/lib/constants";

// ── zod helpers (SQLite: dates arrive as ISO strings from JSON) ──
const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);
const emptyToUndef = (v: unknown) => (v === "" || v == null ? undefined : v);

const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().max(max).nullable());

const optionalEnum = (values: readonly string[]) =>
  z.preprocess(emptyToUndef, z.enum(values as [string, ...string[]]).optional());

const optionalId = z.preprocess(emptyToNull, z.string().min(1).nullable());

const optionalDate = z.preprocess(emptyToNull, z.coerce.date().nullable());

const employeeSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100),
  lastName: z.string().trim().min(1, "Last name is required").max(100),
  fullNameMy: optionalText(200),
  email: z.string().trim().toLowerCase().pipe(z.email("A valid email address is required")),
  phone: optionalText(50),
  dateOfBirth: optionalDate,
  gender: optionalEnum(GENDERS),
  maritalStatus: optionalEnum(MARITAL_STATUSES),
  nationality: optionalText(100),
  nrcNo: optionalText(100),
  address: optionalText(2000),
  photoUrl: optionalText(1000),
  joinDate: z.coerce.date(),
  status: z.preprocess(emptyToUndef, z.enum(EMPLOYEE_STATUSES).default("ACTIVE")),
  employmentType: z.preprocess(emptyToUndef, z.enum(EMPLOYMENT_TYPES).default("FULL_TIME")),
  baseSalary: z.preprocess(
    (v) => (v === "" || v == null ? 0 : v),
    z.coerce.number().int("Base salary must be a whole number of kyat").min(0, "Base salary cannot be negative")
  ),
  departmentId: optionalId,
  positionId: optionalId,
  managerId: optionalId,
  bankName: optionalText(200),
  bankAccountNo: optionalText(100),
  emergencyContact: optionalText(200),
  emergencyPhone: optionalText(50),
});

const listInclude = {
  department: { select: { id: true, name: true } },
  position: { select: { id: true, title: true } },
  manager: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.EmployeeInclude;

// ── GET /api/employees — paginated, filterable directory (RBAC + 3-tier scoped) ──
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "employees", "view");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  const departmentId = sp.get("departmentId") ?? "";
  const status = sp.get("status") ?? "";
  const employmentType = sp.get("employmentType") ?? "";
  const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
  const pageSize = Math.min(
    100,
    Math.max(1, Number.parseInt(sp.get("pageSize") ?? "10", 10) || 10)
  );

  const empScope = employeeScopeWhere(scope) as Prisma.EmployeeWhereInput;
  const deptScope = (await departmentScopeWhere(scope)) as Prisma.DepartmentWhereInput;

  const baseWhere: Prisma.EmployeeWhereInput = { isDeleted: false, ...empScope };
  const where: Prisma.EmployeeWhereInput = { ...baseWhere };
  if (q) {
    const like = containsText(q);
    where.OR = [
      { firstName: like },
      { lastName: like },
      { fullNameMy: like },
      { email: like },
      { employeeNo: like },
    ];
  }
  if (departmentId && scope.tier !== "DEPARTMENT") where.departmentId = departmentId;
  if (status) where.status = status;
  if (employmentType) where.employmentType = employmentType;

  try {
    const [employees, total, totalAll, totalActive, totalProbation, totalDepts] = await Promise.all([
      db.employee.findMany({
        where,
        include: listInclude,
        orderBy: { employeeNo: "asc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.employee.count({ where }),
      db.employee.count({ where: baseWhere }),
      db.employee.count({ where: { ...baseWhere, status: "ACTIVE" } }),
      db.employee.count({ where: { ...baseWhere, status: "PROBATION" } }),
      db.department.count({ where: { isActive: true, ...deptScope } }),
    ]);
    return NextResponse.json({
      employees,
      total,
      page,
      pageSize,
      stats: {
        total: totalAll,
        active: totalActive,
        probation: totalProbation,
        departments: totalDepts,
      },
    });
  } catch (e) {
    console.error("GET /api/employees failed", e);
    return NextResponse.json({ error: "Failed to load employees" }, { status: 500 });
  }
}

// ── POST /api/employees — create employee (auto employeeNo, RBAC + scope checked) ──
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "employees", "create");
  if (error) return error;
  const session = ctx.session;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = employeeSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: issue?.message ?? "Validation failed", field: issue?.path?.join(".") },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // Enforce company/department scope on the target department when non-superadmin
  if (data.departmentId && !ctx.isSuperAdmin) {
    const deptScope = (await departmentScopeWhere(scope)) as Prisma.DepartmentWhereInput;
    const allowedDept = await db.department.findFirst({
      where: { id: data.departmentId, ...deptScope },
      select: { id: true },
    });
    if (!allowedDept) {
      return NextResponse.json({ error: "Target department is outside your company/department scope." }, { status: 403 });
    }
  }

  try {
    const created = await db.$transaction(async (tx) => {
      // Auto-generate EMP-000X from the highest existing employeeNo without scanning all rows
      const latest = await tx.employee.findFirst({
        where: { employeeNo: { startsWith: "EMP-" } },
        orderBy: { employeeNo: "desc" },
        select: { employeeNo: true },
      });
      const currentMax = latest ? Number.parseInt(latest.employeeNo.slice(4), 10) || 0 : 0;
      const employeeNo = `EMP-${String(currentMax + 1).padStart(4, "0")}`;

      return tx.employee.create({
        data: {
          employeeNo,
          firstName: data.firstName,
          lastName: data.lastName,
          fullNameMy: data.fullNameMy,
          email: data.email,
          phone: data.phone,
          dateOfBirth: data.dateOfBirth,
          gender: data.gender,
          maritalStatus: data.maritalStatus,
          nationality: data.nationality,
          nrcNo: data.nrcNo,
          address: data.address,
          photoUrl: data.photoUrl,
          joinDate: data.joinDate,
          status: data.status,
          employmentType: data.employmentType,
          baseSalary: data.baseSalary,
          departmentId: data.departmentId,
          positionId: data.positionId,
          managerId: data.managerId,
          bankName: data.bankName,
          bankAccountNo: data.bankAccountNo,
          emergencyContact: data.emergencyContact,
          emergencyPhone: data.emergencyPhone,
        },
        include: listInclude,
      });
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Employee",
      entityId: created.id,
      detail: `${created.employeeNo} · ${created.firstName} ${created.lastName}`,
    });

    return NextResponse.json({ employee: created }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") {
        const target = Array.isArray(e.meta?.target)
          ? (e.meta.target as string[]).join(", ")
          : String(e.meta?.target ?? "");
        const field = target.includes("email")
          ? "Email"
          : target.includes("employeeNo")
            ? "Employee No"
            : "This value";
        return NextResponse.json(
          { error: `${field} already exists. Please use a different value.` },
          { status: 400 }
        );
      }
      if (e.code === "P2003") {
        return NextResponse.json(
          { error: "Invalid department, position or manager reference." },
          { status: 400 }
        );
      }
    }
    console.error("POST /api/employees failed", e);
    return NextResponse.json({ error: "Failed to create employee" }, { status: 500 });
  }
}
