// Asset assignment API — assign an AVAILABLE asset to an employee
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const ASSET_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];
const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR"] as const;

const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .optional();

const assignSchema = z.object({
  employeeId: z.string().trim().min(1, "Employee is required"),
  conditionOut: z.enum(ASSET_CONDITIONS).nullable().optional(),
  note: optionalText,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// POST /api/assets/:id/assign — manage roles only
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(ASSET_ROLES);
  if (error) return error;
  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = assignSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const asset = await db.asset.findUnique({
    where: { id },
    select: { id: true, assetTag: true, name: true, status: true },
  });
  if (!asset) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }
  if (asset.status !== "AVAILABLE") {
    return NextResponse.json(
      { error: "Asset is not available for assignment." },
      { status: 400 }
    );
  }

  const employee = await db.employee.findFirst({
    where: { id: data.employeeId, isDeleted: false },
    select: { id: true, employeeNo: true, firstName: true, lastName: true },
  });
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 400 });
  }

  try {
    const [assignment] = await db.$transaction([
      db.assetAssignment.create({
        data: {
          assetId: id,
          employeeId: employee.id,
          conditionOut: data.conditionOut ?? null,
          note: data.note ?? null,
          actorId: session.userId,
        },
        include: {
          employee: {
            select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
          },
        },
      }),
      db.asset.update({ where: { id }, data: { status: "ASSIGNED" } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "ASSIGN",
      entity: "AssetAssignment",
      entityId: assignment.id,
      detail: `Assigned asset ${asset.assetTag} "${asset.name}" to ${employee.firstName} ${employee.lastName} (${employee.employeeNo})`,
    });

    return NextResponse.json({ assignment }, { status: 201 });
  } catch (e) {
    console.error("assets assign api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
