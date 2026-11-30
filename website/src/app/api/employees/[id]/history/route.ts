import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const MANAGE_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

const emptyToNull = (v: unknown) => (v === "" || v == null ? null : v);

const optionalText = (max: number) =>
  z.preprocess(emptyToNull, z.string().max(max).nullable());

const optionalId = z.preprocess(emptyToNull, z.string().min(1).nullable());

const historySchema = z.object({
  type: z.enum(["PROMOTION", "TRANSFER", "SALARY_CHANGE", "POSITION_CHANGE"], {
    message: "History type is required",
  }),
  toTitle: optionalText(200),
  toDeptId: optionalId,
  toSalary: z.preprocess(
    emptyToNull,
    z.coerce.number().int("Salary must be a whole number of kyat").min(0, "Salary cannot be negative").nullable()
  ),
  effectiveDate: z.coerce.date(),
  note: optionalText(2000),
});

// ── GET /api/employees/[id]/history — newest first ──
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requireAuth(["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"]);
  if (error) return error;

  const { id } = await params;
  const employee = await db.employee.findFirst({
    where: { id, isDeleted: false },
    select: { id: true },
  });
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const history = await db.employmentHistory.findMany({
    where: { employeeId: id },
    orderBy: [{ effectiveDate: "desc" }, { createdAt: "desc" }],
  });
  return NextResponse.json({ history });
}

// ── POST /api/employees/[id]/history — add record + apply changes ──
export async function POST(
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

  const parsed = historySchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { error: issue?.message ?? "Validation failed", field: issue?.path?.join(".") },
      { status: 400 }
    );
  }
  const data = parsed.data;

  try {
    const history = await db.$transaction(async (tx) => {
      const employee = await tx.employee.findFirst({
        where: { id, isDeleted: false },
        include: {
          department: { select: { name: true } },
          position: { select: { title: true } },
        },
      });
      if (!employee) throw new Error("EMP_NOT_FOUND");

      // Resolve the department NAME for the history record
      let toDeptName: string | null = null;
      if (data.toDeptId) {
        const dept = await tx.department.findUnique({
          where: { id: data.toDeptId },
          select: { name: true },
        });
        if (!dept) throw new Error("DEPT_NOT_FOUND");
        toDeptName = dept.name;
      }

      const record = await tx.employmentHistory.create({
        data: {
          employeeId: id,
          type: data.type,
          fromTitle: employee.position?.title ?? null,
          toTitle: data.toTitle,
          fromDept: employee.department?.name ?? null,
          toDept: toDeptName,
          fromSalary: employee.baseSalary,
          toSalary: data.toSalary,
          effectiveDate: data.effectiveDate,
          note: data.note,
        },
      });

      // Apply the changes to the employee profile
      const empUpdate: Prisma.EmployeeUpdateInput = {};
      if (data.toDeptId) empUpdate.department = { connect: { id: data.toDeptId } };
      if (data.toTitle) {
        const position = await tx.position.findFirst({
          where: { title: data.toTitle },
          select: { id: true },
        });
        if (position) empUpdate.position = { connect: { id: position.id } };
      }
      if (data.toSalary != null) empUpdate.baseSalary = data.toSalary;
      if (Object.keys(empUpdate).length > 0) {
        await tx.employee.update({ where: { id }, data: empUpdate });
      }

      return record;
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "EmploymentHistory",
      entityId: history.id,
      detail: `${data.type} · employee ${id}`,
    });

    return NextResponse.json({ history }, { status: 201 });
  } catch (e) {
    if (e instanceof Error && e.message === "EMP_NOT_FOUND") {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }
    if (e instanceof Error && e.message === "DEPT_NOT_FOUND") {
      return NextResponse.json({ error: "Selected department does not exist" }, { status: 400 });
    }
    console.error("POST /api/employees/[id]/history failed", e);
    return NextResponse.json({ error: "Failed to add history record" }, { status: 500 });
  }
}
