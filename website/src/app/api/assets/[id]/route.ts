// Asset detail API — update + delete
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";

const ASSET_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];
const ASSET_CATEGORIES = ["ELECTRONICS", "FURNITURE", "VEHICLE", "OTHER"] as const;
const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR"] as const;
const ASSET_STATUSES = ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "RETIRED"] as const;

const assetInclude = {
  assignments: {
    where: { returnedAt: null },
    include: {
      employee: {
        select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
      },
    },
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

const priceField = z
  .number()
  .int("Purchase price must be a whole number")
  .nonnegative("Purchase price must be zero or more")
  .nullable()
  .optional();

const assetUpdateSchema = z.object({
  assetTag: z.string().trim().min(1, "Asset tag is required").optional(),
  name: z.string().trim().min(1, "Asset name is required").optional(),
  category: z.enum(ASSET_CATEGORIES).optional(),
  subCategory: z.enum(["CAR", "MOTORCYCLE"]).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
  serialNo: optionalText,
  purchaseDate: dateField,
  purchasePrice: priceField,
  status: z.enum(ASSET_STATUSES).optional(),
  condition: z.enum(ASSET_CONDITIONS).optional(),
  note: optionalText,
});

function zodFirstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input";
}

function isP2002(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    String((e as { code: unknown }).code) === "P2002"
  );
}

// PATCH /api/assets/:id — manage roles only (fields + status)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(ASSET_ROLES);
  if (error) return error;
  const { id } = await params;

  const existing = await db.asset.findUnique({
    where: { id },
    select: { id: true, assetTag: true, name: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = assetUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  // Tag uniqueness excluding self
  if (data.assetTag && data.assetTag !== existing.assetTag) {
    const duplicate = await db.asset.findFirst({
      where: { assetTag: data.assetTag, id: { not: id } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json({ error: "Asset tag already exists" }, { status: 400 });
    }
  }

  try {
    const asset = await db.asset.update({
      where: { id },
      data: {
        ...(data.assetTag !== undefined ? { assetTag: data.assetTag } : {}),
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.subCategory !== undefined
          ? { subCategory: data.category && data.category !== "VEHICLE" ? null : data.subCategory }
          : {}),
        ...(data.capacity !== undefined
          ? { capacity: data.category && data.category !== "VEHICLE" ? null : data.capacity }
          : {}),
        ...(data.serialNo !== undefined ? { serialNo: data.serialNo } : {}),
        ...(data.purchaseDate !== undefined ? { purchaseDate: data.purchaseDate } : {}),
        ...(data.purchasePrice !== undefined ? { purchasePrice: data.purchasePrice } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.condition !== undefined ? { condition: data.condition } : {}),
        ...(data.note !== undefined ? { note: data.note } : {}),
      },
      include: assetInclude,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Asset",
      entityId: id,
      detail: `Updated asset ${asset.assetTag} "${asset.name}"`,
    });

    return NextResponse.json({ asset });
  } catch (e) {
    if (isP2002(e)) {
      return NextResponse.json({ error: "Asset tag already exists" }, { status: 400 });
    }
    console.error("assets api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/assets/:id — manage roles only; blocked while actively assigned
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(ASSET_ROLES);
  if (error) return error;
  const { id } = await params;

  const asset = await db.asset.findUnique({
    where: { id },
    select: { id: true, assetTag: true, name: true },
  });
  if (!asset) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  const activeAssignment = await db.assetAssignment.findFirst({
    where: { assetId: id, returnedAt: null },
    select: { id: true },
  });
  if (activeAssignment) {
    return NextResponse.json(
      { error: "Cannot delete: the asset is currently assigned. Record a return first." },
      { status: 400 }
    );
  }

  try {
    const historyCount = await db.assetAssignment.count({ where: { assetId: id } });
    // Remove the asset together with its (past) assignment history in one transaction.
    await db.$transaction([
      db.assetAssignment.deleteMany({ where: { assetId: id } }),
      db.asset.delete({ where: { id } }),
    ]);

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Asset",
      entityId: id,
      detail: `Deleted asset ${asset.assetTag} "${asset.name}"${historyCount > 0 ? ` (with ${historyCount} past assignment record(s))` : ""}`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("assets api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
