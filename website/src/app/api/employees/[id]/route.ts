import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  GENDERS,
  MARITAL_STATUSES,
} from "@/lib/constants";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// ── zod helpers (must stay in sync with POST /api/employees) ──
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

const detailInclude = {
  department: { select: { id: true, name: true } },
  position: { select: { id: true, title: true } },
  manager: { select: { id: true, firstName: true, lastName: true } },
  user: { select: { id: true, email: true, role: true, isActive: true } },
  historyRecords: { orderBy: [{ effectiveDate: "desc" as const }, { createdAt: "desc" as const }] },
};

// ── GET /api/employees/[id] — full profile ──
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth(["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"]);
  if (error) return error;

  const { id } = await params;
  const employee = await db.employee.findFirst({
    where: { id, isDeleted: false },
    include: detailInclude,
  });
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }
  return NextResponse.json({ employee });
}

// ── PUT /api/employees/[id] — update full profile ──
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const before = await db.employee.findFirst({ where: { id, isDeleted: false } });
  if (!before) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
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

  const updateData = {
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
  };

  // Compute changed keys for the audit trail
  const beforeMap = before as unknown as Record<string, unknown>;
  const changed: string[] = [];
  for (const [key, value] of Object.entries(updateData)) {
    const prev = beforeMap[key];
    const same =
      value instanceof Date && prev instanceof Date
        ? value.getTime() === prev.getTime()
        : value === prev;
    if (!same) changed.push(key);
  }

  try {
    const updated = await db.employee.update({
      where: { id },
      data: updateData,
      include: detailInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Employee",
      entityId: id,
      detail: changed.length ? `Updated: ${changed.join(", ")}` : "No changes",
    });

    return NextResponse.json({ employee: updated });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") {
        const target = Array.isArray(e.meta?.target)
          ? (e.meta.target as string[]).join(", ")
          : String(e.meta?.target ?? "");
        const field = target.includes("email") ? "Email" : "This value";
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
    console.error("PUT /api/employees/[id] failed", e);
    return NextResponse.json({ error: "Failed to update employee" }, { status: 500 });
  }
}

// ── DELETE /api/employees/[id] — soft delete + deactivate user ──
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, error } = await requireAuth(MANAGE_ROLES);
  if (error) return error;

  const { id } = await params;
  const existing = await db.employee.findFirst({
    where: { id, isDeleted: false },
    select: { id: true, employeeNo: true, firstName: true, lastName: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  try {
    await db.$transaction([
      db.employee.update({ where: { id }, data: { isDeleted: true } }),
      db.user.updateMany({ where: { employeeId: id }, data: { isActive: false } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Employee",
      entityId: id,
      detail: `Soft delete · ${existing.employeeNo} · ${existing.firstName} ${existing.lastName}`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/employees/[id] failed", e);
    return NextResponse.json({ error: "Failed to delete employee" }, { status: 500 });
  }
}
