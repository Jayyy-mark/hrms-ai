// Asset & Vehicle Requests API — list (with live availability) + create
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { containsText, db } from "@/lib/db";
import { logAudit } from "@/lib/auth";
import {
  canUpdate,
  companyEntityScopeWhere,
  employeeRelationScopeWhere,
  getAccessContext,
  readRequestedCompanyId,
  resolveCompanyScope,
  type CompanyScope,
} from "@/lib/guard";
import { realtimeBus } from "@/lib/realtime";
import {
  ASSET_CATEGORIES,
  ASSET_REQUEST_STATUSES,
  VEHICLE_TYPES,
  formatDate,
} from "@/lib/constants";

const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

const REQUEST_INCLUDE = {
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      fullNameMy: true,
      department: { select: { name: true, nameMy: true } },
    },
  },
  assignedAsset: {
    select: {
      id: true,
      assetTag: true,
      name: true,
      category: true,
      subCategory: true,
      serialNo: true,
      status: true,
    },
  },
  driver: {
    select: {
      id: true,
      name: true,
      nameMy: true,
      phone: true,
      licenseNo: true,
      status: true,
    },
  },
  reviewedBy: {
    select: { id: true, name: true },
  },
} as const;

type AssetRequestRow = Prisma.AssetRequestGetPayload<{ include: typeof REQUEST_INCLUDE }>;

const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .optional();

const createRequestSchema = z
  .object({
    category: z.enum(ASSET_CATEGORIES).default("VEHICLE"),
    vehicleType: z.enum(VEHICLE_TYPES).nullable().optional(),
    requestDate: z
      .string()
      .trim()
      .min(1, "Request date is required")
      .refine((v) => !Number.isNaN(new Date(v).getTime()), "Invalid request date"),
    startTime: optionalText,
    returnTime: optionalText,
    startLocation: optionalText,
    endLocation: optionalText,
    passengers: z.number().int().min(1, "Passengers must be at least 1").max(50).nullable().optional(),
    waitingTime: z.boolean().default(false),
    purpose: z
      .string()
      .trim()
      .min(2, "Purpose is required")
      .max(500, "Purpose is too long"),
  })
  .refine(
    (data) => data.category !== "VEHICLE" || data.vehicleType === "CAR" || data.vehicleType === "MOTORCYCLE",
    { message: "Please select Car or Motorcycle for vehicle requests", path: ["vehicleType"] }
  );

function parseDate(value: string): Date {
  const normalized = value.length === 10 ? `${value}T00:00:00.000Z` : value;
  return new Date(normalized);
}

function isP2002(e: unknown): boolean {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    String((e as { code: unknown }).code) === "P2002"
  );
}

/** Next sequential request number based on the highest existing REQ-####. */
async function nextRequestNo(): Promise<string> {
  const rows = await db.assetRequest.findMany({
    where: { requestNo: { startsWith: "REQ-" } },
    select: { requestNo: true },
  });
  let max = 0;
  for (const row of rows) {
    const m = /^REQ-(\d+)$/.exec(row.requestNo);
    if (m) max = Math.max(max, Number.parseInt(m[1], 10));
  }
  return `REQ-${String(max + 1).padStart(4, "0")}`;
}

async function getAvailabilitySummary(scope?: CompanyScope) {
  const assets = await db.asset.findMany({
    where: {
      status: { not: "RETIRED" },
      ...(scope ? (companyEntityScopeWhere(scope) as Prisma.AssetWhereInput) : {}),
    },
    select: {
      id: true,
      assetTag: true,
      name: true,
      category: true,
      subCategory: true,
      capacity: true,
      serialNo: true,
      status: true,
      condition: true,
    },
    orderBy: [{ category: "asc" }, { assetTag: "asc" }],
  });

  const vehicles = assets.filter((a) => a.category === "VEHICLE");
  const cars = vehicles.filter((v) => v.subCategory === "CAR");
  const motorcycles = vehicles.filter((v) => v.subCategory === "MOTORCYCLE");

  return {
    cars: {
      total: cars.length,
      available: cars.filter((c) => c.status === "AVAILABLE").length,
      assigned: cars.filter((c) => c.status === "ASSIGNED").length,
      maintenance: cars.filter((c) => c.status === "MAINTENANCE").length,
    },
    motorcycles: {
      total: motorcycles.length,
      available: motorcycles.filter((m) => m.status === "AVAILABLE").length,
      assigned: motorcycles.filter((m) => m.status === "ASSIGNED").length,
      maintenance: motorcycles.filter((m) => m.status === "MAINTENANCE").length,
    },
    otherVehicles: {
      total: vehicles.filter((v) => !v.subCategory).length,
      available: vehicles.filter((v) => !v.subCategory && v.status === "AVAILABLE").length,
    },
    availableAssets: assets.filter((a) => a.status === "AVAILABLE"),
  };
}

// GET /api/asset-requests — list requests + live availability counts (3-tier scoped)
export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const scope = await resolveCompanyScope(ctx, readRequestedCompanyId(req));

  const sp = req.nextUrl.searchParams;
  const status = sp.get("status");
  const category = sp.get("category");
  const vehicleType = sp.get("vehicleType");
  const q = sp.get("q")?.trim();
  const mineOnly = sp.get("mine") === "1" || sp.get("mine") === "true";
  const page = Math.max(1, Number(sp.get("page")) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize")) || 20));

  const canReview = (REVIEW_ROLES.includes(ctx.role) || canUpdate(ctx, "assetRequests")) && !mineOnly;

  const where: Prisma.AssetRequestWhereInput = {};
  if (!canReview) {
    if (!ctx.session.employeeId) {
      const availability = await getAvailabilitySummary(scope);
      return NextResponse.json({
        requests: [],
        total: 0,
        pendingCount: 0,
        page,
        pageSize,
        availability,
      });
    }
    where.employeeId = ctx.session.employeeId;
  } else {
    Object.assign(where, employeeRelationScopeWhere(scope));
  }

  if (status && (ASSET_REQUEST_STATUSES as readonly string[]).includes(status)) {
    where.status = status;
  }
  if (category && (ASSET_CATEGORIES as readonly string[]).includes(category)) {
    where.category = category;
  }
  if (vehicleType && (VEHICLE_TYPES as readonly string[]).includes(vehicleType)) {
    where.vehicleType = vehicleType;
  }
  if (q) {
    const like = containsText(q);
    where.OR = [
      { requestNo: like },
      { purpose: like },
      { startLocation: like },
      { endLocation: like },
      {
        employee: {
          OR: [{ firstName: like }, { lastName: like }, { employeeNo: like }],
        },
      },
    ];
  }

  const pendingWhere: Prisma.AssetRequestWhereInput = canReview
    ? { status: "PENDING" }
    : { status: "PENDING", employeeId: ctx.session.employeeId ?? "__none__" };

  const [requests, total, pendingCount, availability] = await Promise.all([
    db.assetRequest.findMany({
      where,
      include: REQUEST_INCLUDE,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.assetRequest.count({ where }),
    db.assetRequest.count({ where: pendingWhere }),
    getAvailabilitySummary(),
  ]);

  return NextResponse.json({
    requests,
    total,
    pendingCount,
    page,
    pageSize,
    availability,
  });
}

// POST /api/asset-requests — submit a new asset/vehicle request
export async function POST(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!ctx.session.employeeId) {
    return NextResponse.json(
      { error: "No employee profile linked to your account" },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = createRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const data = parsed.data;
  const requestDate = parseDate(data.requestDate);

  try {
    let created: AssetRequestRow | null = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      const requestNo = await nextRequestNo();
      try {
        created = await db.assetRequest.create({
          data: {
            requestNo,
            employeeId: ctx.session.employeeId,
            category: data.category,
            vehicleType: data.category === "VEHICLE" ? (data.vehicleType ?? null) : null,
            requestDate,
            startTime: data.startTime ?? null,
            returnTime: data.returnTime ?? null,
            startLocation: data.startLocation ?? null,
            endLocation: data.endLocation ?? null,
            passengers: data.category === "VEHICLE" ? (data.passengers ?? 1) : null,
            waitingTime: data.category === "VEHICLE" ? data.waitingTime : false,
            purpose: data.purpose,
            status: "PENDING",
          },
          include: REQUEST_INCLUDE,
        });
      } catch (e) {
        if (!isP2002(e)) throw e;
      }
    }

    if (!created) {
      return NextResponse.json(
        { error: "Could not generate a unique request number. Please try again." },
        { status: 500 }
      );
    }

    // Notify Admin / HR / Super Admin users about the new request
    try {
      const admins = await db.user.findMany({
        where: {
          isActive: true,
          role: { in: ["SUPER_ADMIN", "ADMIN", "HR"] },
          id: { not: ctx.session.userId },
        },
        select: { id: true },
      });
      if (admins.length > 0) {
        const empName = `${created.employee.firstName} ${created.employee.lastName}`.trim();
        const typeLabel =
          created.category === "VEHICLE"
            ? created.vehicleType === "MOTORCYCLE"
              ? "Motorcycle"
              : "Car"
            : created.category;
        const notifTitle = `New ${typeLabel} Request (${created!.requestNo})`;
        const notifBody = `${empName} requested a ${typeLabel.toLowerCase()} for ${formatDate(created!.requestDate)}${
          created!.startTime ? ` at ${created!.startTime}` : ""
        }.`;
        await db.notification.createMany({
          data: admins.map((u) => ({
            userId: u.id,
            title: notifTitle,
            body: notifBody,
            type: "INFO",
            link: "/dashboard/asset-requests",
          })),
        });
        realtimeBus.emit({
          userIds: admins.map((u) => u.id),
          payload: {
            type: "notification",
            action: "CREATED",
            id: created.id,
            title: notifTitle,
            body: notifBody,
            link: "/dashboard/asset-requests",
            category: "ASSET_REQUEST",
            notificationType: "INFO",
          },
        });
      }
    } catch (e) {
      console.error("asset request admin notification failed", e);
    }

    realtimeBus.emit({
      userIds: [ctx.session.userId],
      reviewerBroadcast: true,
      payload: {
        type: "asset_request",
        action: "CREATED",
        id: created.id,
      },
    });

    await logAudit({
      userId: ctx.session.userId,
      userName: ctx.session.name,
      action: "CREATE",
      entity: "AssetRequest",
      entityId: created.id,
      detail: `Submitted ${created.requestNo} (${created.vehicleType ?? created.category}) for ${formatDate(created.requestDate)}`,
    });

    return NextResponse.json({ request: created }, { status: 201 });
  } catch (e) {
    console.error("asset-requests POST error:", e);
    return NextResponse.json(
      { error: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}

