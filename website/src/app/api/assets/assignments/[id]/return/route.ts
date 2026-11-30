// Asset assignment return API — mark an active assignment as returned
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

const returnSchema = z.object({
  conditionIn: z.enum(ASSET_CONDITIONS).nullable().optional(),
  note: optionalText,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

// POST /api/assets/assignments/:id/return — manage roles only
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(ASSET_ROLES);
  if (error) return error;
  const { id } = await params;

  const body = await req.json().catch(() => null);
  const parsed = returnSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const assignment = await db.assetAssignment.findUnique({
    where: { id },
    include: {
      asset: { select: { id: true, assetTag: true, name: true } },
      employee: { select: { employeeNo: true, firstName: true, lastName: true } },
    },
  });
  if (!assignment) {
    return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  }
  if (assignment.returnedAt) {
    return NextResponse.json({ error: "This asset has already been returned." }, { status: 400 });
  }

  try {
    const [updated] = await db.$transaction([
      db.assetAssignment.update({
        where: { id },
        data: {
          returnedAt: new Date(),
          conditionIn: data.conditionIn ?? null,
          ...(data.note !== undefined ? { note: data.note } : {}),
        },
        include: {
          employee: {
            select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
          },
        },
      }),
      db.asset.update({
        where: { id: assignment.assetId },
        data: { status: "AVAILABLE" },
      }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "RETURN",
      entity: "AssetAssignment",
      entityId: id,
      detail: `Recorded return of asset ${assignment.asset.assetTag} "${assignment.asset.name}" from ${assignment.employee.firstName} ${assignment.employee.lastName} (${assignment.employee.employeeNo})`,
    });

    return NextResponse.json({ assignment: updated });
  } catch (e) {
    console.error("assets return api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
