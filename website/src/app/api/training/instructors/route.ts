// Instructor picker API — active users (id + name) for the training form
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

const MANAGEMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

// GET /api/training/instructors — minimal active-user list for select inputs
export async function GET() {
  const { error } = await requireAuth(MANAGEMENT_ROLES);
  if (error) return error;

  const instructors = await db.user.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, nameMy: true },
  });

  return NextResponse.json({ instructors });
}
