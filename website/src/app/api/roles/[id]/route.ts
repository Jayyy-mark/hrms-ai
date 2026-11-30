// Role detail API — update or delete a role (SUPER_ADMIN only).
// PUT    /api/roles/:id — rename / describe / save permission matrix
// DELETE /api/roles/:id — remove a custom role (blocked while users are assigned)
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
import { SUPER_ADMIN_KEY } from "@/lib/roles";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(50).optional(),
  nameMy: z.string().trim().max(80).nullable().optional(),
  description: z.string().trim().max(200).nullable().optional(),
  permissions: z.record(z.string(), z.any()).optional(),
});

function cleanMatrix(raw: Record<string, unknown>): RoleMatrix {
  const matrix = emptyMatrix();
  for (const key of MODULE_KEYS) {
    if (key in raw) {
      matrix[key] = normalizeModulePermissions(raw[key]);
    }
  }
  return matrix;
}

// PUT /api/roles/:id
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;
  const { id } = await params;

  const role = await db.role.findUnique({ where: { id } });
  if (!role) {
    return NextResponse.json({ error: "Role not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // Lock rules: system roles keep their name; SUPER_ADMIN permissions are immutable
  // to prevent lockout.
  const isSuperAdminRole = role.key === SUPER_ADMIN_KEY;
  if (role.isSystem && (data.name !== undefined || data.nameMy !== undefined)) {
    return NextResponse.json(
      { error: "System role names cannot be changed" },
      { status: 400 }
    );
  }
  if (isSuperAdminRole && data.permissions !== undefined) {
    return NextResponse.json(
      { error: "Super Admin permissions are fixed and cannot be changed" },
      { status: 400 }
    );
  }

  const updateData: {
    name?: string;
    nameMy?: string | null;
    description?: string | null;
    permissions?: string;
  } = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.nameMy !== undefined) updateData.nameMy = data.nameMy || null;
  if (data.description !== undefined) updateData.description = data.description || null;
  if (data.permissions !== undefined) {
    updateData.permissions = serializeRolePermissions(cleanMatrix(data.permissions));
  }

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  try {
    const updated = await db.role.update({
      where: { id },
      data: updateData,
    });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "Role",
      entityId: id,
      detail: `Updated role "${updated.name}" (${updated.key})${
        data.permissions !== undefined ? " — permissions changed" : ""
      }`,
    });

    return NextResponse.json({
      role: {
        id: updated.id,
        key: updated.key,
        name: updated.name,
        nameMy: updated.nameMy,
        description: updated.description,
        isSystem: updated.isSystem,
        locked: updated.key === SUPER_ADMIN_KEY,
        permissions: parseRolePermissions(updated.permissions),
      },
    });
  } catch (e) {
    console.error("PUT /api/roles/:id failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/roles/:id — custom roles only
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;
  const { id } = await params;

  const role = await db.role.findUnique({ where: { id } });
  if (!role) {
    return NextResponse.json({ error: "Role not found" }, { status: 404 });
  }
  if (role.isSystem) {
    return NextResponse.json({ error: "System roles cannot be deleted" }, { status: 400 });
  }

  const assigned = await db.user.count({ where: { role: role.key } });
  if (assigned > 0) {
    return NextResponse.json(
      {
        error: `${assigned} user${assigned === 1 ? " is" : "s are"} still assigned to this role. Move them to another role first.`,
      },
      { status: 400 }
    );
  }

  try {
    await db.role.delete({ where: { id } });
    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "Role",
      entityId: id,
      detail: `Deleted role "${role.name}" (${role.key})`,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/roles/:id failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
