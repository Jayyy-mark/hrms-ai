import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { companyEntityScopeWhere, requireApiAccess } from "@/lib/guard";

const createDriverSchema = z.object({
  name: z.string().trim().min(2, "Driver name is required").max(120),
  nameMy: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().min(5, "Phone number is required").max(40),
  licenseNo: z.string().trim().max(60).optional().nullable(),
});

// GET /api/drivers — list active drivers scoped to company
export async function GET(req: NextRequest) {
  const { scope, error } = await requireApiAccess(req, "assetRequests", "view");
  if (error) return error;

  const driverScope = companyEntityScopeWhere(scope);
  let drivers = await db.driver.findMany({
    where: { isActive: true, ...driverScope },
    orderBy: [{ status: "asc" }, { name: "asc" }],
  });

  if (drivers.length === 0) {
    const countAll = await db.driver.count();
    if (countAll === 0) {
      await db.driver.createMany({
        data: [
          { name: "U Kyaw Zin", nameMy: "ဦးကျော်ဇင်", phone: "09-791002211", licenseNo: "YGN-DL-1042", status: "AVAILABLE", companyId: scope.companyId },
          { name: "Ko Aung Min", nameMy: "ကိုအောင်မင်း", phone: "09-442118899", licenseNo: "YGN-DL-2188", status: "AVAILABLE", companyId: scope.companyId },
          { name: "Ko Zaw Htet", nameMy: "ကိုဇော်ထက်", phone: "09-253309912", licenseNo: "YGN-DL-3074", status: "AVAILABLE", companyId: scope.companyId },
        ],
      });
      drivers = await db.driver.findMany({
        where: { isActive: true, ...driverScope },
        orderBy: [{ status: "asc" }, { name: "asc" }],
      });
    }
  }

  return NextResponse.json({ drivers });
}

// POST /api/drivers — add a new driver
export async function POST(req: NextRequest) {
  const { ctx, scope, error } = await requireApiAccess(req, "assets", "create");
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = createDriverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid driver input" },
      { status: 400 }
    );
  }

  const driver = await db.driver.create({
    data: {
      name: parsed.data.name,
      nameMy: parsed.data.nameMy || null,
      phone: parsed.data.phone,
      licenseNo: parsed.data.licenseNo || null,
      status: "AVAILABLE",
      companyId: scope.companyId ?? ctx.companyId,
    },
  });

  return NextResponse.json({ driver }, { status: 201 });
}
