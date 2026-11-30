// Assets API — list + create (asset tag auto-generation with P2002 retry)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { containsText, db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import { companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";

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

type AssetWithAssignment = Prisma.AssetGetPayload<{ include: typeof assetInclude }>;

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

const assetCreateSchema = z.object({
  assetTag: optionalText,
  name: z.string().trim().min(1, "Asset name is required"),
  category: z.enum(ASSET_CATEGORIES).default("ELECTRONICS"),
  subCategory: z.enum(["CAR", "MOTORCYCLE"]).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
  serialNo: optionalText,
  purchaseDate: dateField,
  purchasePrice: priceField,
  condition: z.enum(ASSET_CONDITIONS).default("GOOD"),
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

/** Next sequential tag based on the highest existing AST-#### tag. */
async function nextAssetTag(): Promise<string> {
  const rows = await db.asset.findMany({
    where: { assetTag: { startsWith: "AST-" } },
    select: { assetTag: true },
  });
  let max = 0;
  for (const row of rows) {
    const m = /^AST-(\d+)$/.exec(row.assetTag);
    if (m) max = Math.max(max, Number.parseInt(m[1], 10));
  }
  return `AST-${String(max + 1).padStart(4, "0")}`;
}

// GET /api/assets?status=&category=&q=&companyId= — newest first, RBAC + company scoped
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "assets", "view");
  if (error) return error;

  const sp = req.nextUrl.searchParams;
  const status = sp.get("status");
  const category = sp.get("category");
  const q = sp.get("q");

  const where: Prisma.AssetWhereInput = { ...(companyEntityScopeWhere(scope) as Prisma.AssetWhereInput) };
  if (status && (ASSET_STATUSES as readonly string[]).includes(status)) {
    where.status = status;
  }
  if (category && (ASSET_CATEGORIES as readonly string[]).includes(category)) {
    where.category = category;
  }
  const term = q?.trim();
  if (term) {
    const like = containsText(term);
    where.OR = [{ name: like }, { assetTag: like }];
  }

  const assets = await db.asset.findMany({
    where,
    orderBy: { createdAt: "desc" },
    include: assetInclude,
  });

  return NextResponse.json({ assets });
}

// POST /api/assets — RBAC create permission + tags companyId
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "assets", "create");
  if (error) return error;
  const session = ctx.session;

  const body = await req.json().catch(() => null);
  const parsed = assetCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodFirstError(parsed.error) }, { status: 400 });
  }
  const data = parsed.data;

  const baseData = {
    name: data.name,
    category: data.category,
    subCategory: data.category === "VEHICLE" ? (data.subCategory ?? null) : null,
    capacity: data.category === "VEHICLE" ? (data.capacity ?? null) : null,
    serialNo: data.serialNo,
    purchaseDate: data.purchaseDate ?? null,
    purchasePrice: data.purchasePrice ?? null,
    condition: data.condition,
    note: data.note,
    companyId: scope.companyId ?? ctx.companyId,
  };

  try {
    let asset: AssetWithAssignment | null = null;

    if (data.assetTag) {
      // Explicit tag — friendly duplicate check, single attempt.
      const duplicate = await db.asset.findUnique({
        where: { assetTag: data.assetTag },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json({ error: "Asset tag already exists" }, { status: 400 });
      }
      asset = await db.asset.create({
        data: { ...baseData, assetTag: data.assetTag },
        include: assetInclude,
      });
    } else {
      // Auto-generate "AST-000N"; retry on tag races (P2002) up to 5 times.
      for (let attempt = 0; attempt < 5 && !asset; attempt++) {
        const tag = await nextAssetTag();
        try {
          asset = await db.asset.create({
            data: { ...baseData, assetTag: tag },
            include: assetInclude,
          });
        } catch (e) {
          if (!isP2002(e)) throw e;
        }
      }
      if (!asset) {
        return NextResponse.json(
          { error: "Could not generate a unique asset tag. Please try again." },
          { status: 500 }
        );
      }
    }

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Asset",
      entityId: asset.id,
      detail: `Created asset ${asset.assetTag} "${asset.name}"`,
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (e) {
    if (isP2002(e)) {
      return NextResponse.json({ error: "Asset tag already exists" }, { status: 400 });
    }
    console.error("assets api error:", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
