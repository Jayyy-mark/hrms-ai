// Payroll periods API — list + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { companyEntityScopeWhere, employeeRelationScopeWhere, requireApiAccess } from "@/lib/guard";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtcDate(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function prismaErrorResponse(e: unknown, uniqueMessage: string): NextResponse {
  const code = typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";
  if (code === "P2002") {
    return NextResponse.json({ error: uniqueMessage }, { status: 400 });
  }
  console.error("payroll api error:", e);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

const periodCreateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(4, "Period name must be at least 4 characters (e.g. 2025-01)")
      .max(40, "Period name is too long"),
    startDate: z.string().regex(ISO_DATE, "Period start date is required"),
    endDate: z.string().regex(ISO_DATE, "Period end date is required"),
  })
  .refine(
    (v) => toUtcDate(v.endDate).getTime() >= toUtcDate(v.startDate).getTime(),
    { message: "End date must be on or after the start date", path: ["endDate"] }
  );

// GET /api/payroll/periods — newest first, scoped by company/department
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "payroll", "view");
  if (error) return error;

  const periodScope = companyEntityScopeWhere(scope);
  const payrollScope = employeeRelationScopeWhere(scope);

  const [periods, sums] = await Promise.all([
    db.payrollPeriod.findMany({
      where: periodScope,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        startDate: true,
        endDate: true,
        status: true,
        createdAt: true,
        _count: { select: { payrolls: { where: payrollScope } } },
      },
    }),
    db.payroll.groupBy({
      by: ["periodId"],
      where: payrollScope,
      _sum: { netPay: true },
    }),
  ]);

  const netByPeriod = new Map<string, number>(sums.map((s) => [s.periodId, s._sum.netPay ?? 0]));

  return NextResponse.json({
    periods: periods.map((p) => ({
      id: p.id,
      name: p.name,
      startDate: p.startDate,
      endDate: p.endDate,
      status: p.status,
      createdAt: p.createdAt,
      payslipCount: p._count.payrolls,
      netTotal: netByPeriod.get(p.id) ?? 0,
    })),
  });
}

// POST /api/payroll/periods — create a new draft period
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "payroll", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = periodCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const duplicate = await db.payrollPeriod.findUnique({
    where: { name: data.name },
    select: { id: true },
  });
  if (duplicate) {
    return NextResponse.json({ error: `Payroll period "${data.name}" already exists` }, { status: 400 });
  }

  try {
    const period = await db.payrollPeriod.create({
      data: {
        name: data.name,
        startDate: toUtcDate(data.startDate),
        endDate: toUtcDate(data.endDate),
        status: "DRAFT",
        companyId: scope.companyId ?? ctx.companyId,
      },
      select: { id: true, name: true, startDate: true, endDate: true, status: true, createdAt: true },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "PayrollPeriod",
      entityId: period.id,
      detail: `Created payroll period "${period.name}"`,
    });

    return NextResponse.json({ period }, { status: 201 });
  } catch (e) {
    return prismaErrorResponse(e, `Payroll period "${data.name}" already exists`);
  }
}
