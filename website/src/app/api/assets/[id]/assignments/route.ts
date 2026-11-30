// Asset assignment history API — full assignment list for one asset
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

const ASSET_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// GET /api/assets/:id/assignments — newest first, with employee names
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth(ASSET_ROLES);
  if (error) return error;
  const { id } = await params;

  const asset = await db.asset.findUnique({ where: { id }, select: { id: true } });
  if (!asset) {
    return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  }

  const assignments = await db.assetAssignment.findMany({
    where: { assetId: id },
    orderBy: { assignedAt: "desc" },
    include: {
      employee: {
        select: { id: true, employeeNo: true, firstName: true, lastName: true, fullNameMy: true },
      },
    },
  });

  return NextResponse.json({ assignments });
}
