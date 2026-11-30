// Roles API — dynamic role management (SUPER_ADMIN only).
// GET    /api/roles — list roles with saved permission matrix + user counts
// POST   /api/roles — create a custom role (optionally copying an existing matrix)
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import {
  MODULE_KEYS,
  emptyMatrix,
  normalizeModulePermissions,
  parseRolePermissions,
  serializeRolePermissions,
  type RoleMatrix,
} from "@/lib/permissions";
import { ensureSystemRoles, uniqueRoleKey, isValidRoleKey } from "@/lib/roles";

const createSchema = z.object({
  name: z.string().trim().min(1).max(50),
  nameMy: z.string().trim().max(80).optional().nullable(),
  description: z.string().trim().max(200).optional().nullable(),
  /** Copy the starting matrix from an existing role key (optional). */
  copyFrom: z.string().trim().max(50).optional().nullable(),
  /** Explicit starting matrix — wins over copyFrom when provided. */
  permissions: z.record(z.string(), z.any()).optional(),
});

// GET /api/roles
export async function GET() {
  const { error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  await ensureSystemRoles();

  const [roles, counts] = await Promise.all([
    db.role.findMany({ orderBy: [{ isSystem: "desc" }, { name: "asc" }] }),
    db.user.groupBy({ by: ["role"], _count: { _all: true } }),
  ]);
  const countMap = new Map(counts.map((c) => [c.role, c._count._all]));

  return NextResponse.json({
    roles: roles.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      nameMy: r.nameMy,
      description: r.description,
      isSystem: r.isSystem,
      locked: r.key === "SUPER_ADMIN",
      permissions: parseRolePermissions(r.permissions) ?? emptyMatrix(),
      userCount: countMap.get(r.key) ?? 0,
    })),
  });
}

// POST /api/roles
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;

  const body = await req.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const { name, nameMy, description, copyFrom, permissions } = parsed.data;

  // Starting matrix: explicit matrix → copied role → all empty.
  let matrix: RoleMatrix = emptyMatrix();
  if (permissions) {
    for (const key of MODULE_KEYS) {
      if (key in permissions) {
        matrix[key] = normalizeModulePermissions(permissions[key]);
      }
    }
  } else if (copyFrom) {
    if (!(await isValidRoleKey(copyFrom))) {
      return NextResponse.json({ error: "Copy-from role not found" }, { status: 400 });
    }
    const source = await db.role.findUnique({
      where: { key: copyFrom },
      select: { permissions: true },
    });
    matrix = parseRolePermissions(source?.permissions) ?? emptyMatrix();
  }

  try {
    const key = await uniqueRoleKey(name);
    const role = await db.role.create({
      data: {
        key,
        name,
        nameMy: nameMy || null,
        description: description || null,
        isSystem: false,
        permissions: serializeRolePermissions(matrix),
      },
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "CREATE",
      entity: "Role",
      entityId: role.id,
      detail: `Created role "${role.name}" (${role.key})${copyFrom ? ` from ${copyFrom}` : ""}`,
    });

    return NextResponse.json({
      role: {
        id: role.id,
        key: role.key,
        name: role.name,
        nameMy: role.nameMy,
        description: role.description,
        isSystem: role.isSystem,
        locked: false,
        permissions: matrix,
        userCount: 0,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create role";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
