// User detail API — update or delete a user account (SUPER_ADMIN only).
// PUT    /api/users/:id — profile fields, role, permissions, active, password, employee link
// DELETE /api/users/:id — remove the account (with lockout protection)
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireAuth, logAudit } from "@/lib/auth";
import {
  MODULE_KEYS,
  normalizeModulePermissions,
  parsePermissions,
  serializePermissions,
  type CustomPermissions,
} from "@/lib/permissions";
import { isValidRoleKey, isLastActiveSuperAdmin, SUPER_ADMIN_KEY } from "@/lib/roles";

const userUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  nameMy: z.string().trim().max(80).nullable().optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  role: z.string().trim().min(1).max(50).optional(),
  permissions: z.record(z.string(), z.any()).nullable().optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(6, "Password must be at least 6 characters").optional(),
  employeeId: z.string().trim().nullable().optional(),
});

const SELECT = {
  id: true,
  email: true,
  name: true,
  nameMy: true,
  role: true,
  permissions: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  employee: {
    select: {
      id: true,
      employeeNo: true,
      firstName: true,
      lastName: true,
      department: { select: { id: true, name: true, companyId: true } },
    },
  },
} as const;

type SelectedUser = {
  id: string;
  email: string;
  name: string;
  nameMy: string | null;
  role: string;
  permissions: string | null;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  employee: {
    id: string;
    employeeNo: string;
    firstName: string;
    lastName: string;
    department: { id: string; name: string; companyId: string | null } | null;
  } | null;
};

function serializeUser(u: SelectedUser, roleName: string | undefined) {
  return {
    ...u,
    roleName,
    permissions: parsePermissions(u.permissions),
    hasCustomPermissions: u.permissions !== null && u.permissions.trim().length > 0,
  };
}

// PUT /api/users/:id
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;
  const { id } = await params;

  if (id === session.userId) {
    return NextResponse.json(
      { error: "You cannot modify your own account here. Ask another super admin." },
      { status: 400 }
    );
  }

  const existing = await db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, isActive: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => null);
  const parsed = userUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  // Role change validation
  if (data.role && data.role !== existing.role && !(await isValidRoleKey(data.role))) {
    return NextResponse.json({ error: "Unknown role" }, { status: 400 });
  }

  // Email uniqueness
  if (data.email && data.email !== existing.email) {
    const clash = await db.user.findUnique({ where: { email: data.email }, select: { id: true } });
    if (clash) {
      return NextResponse.json({ error: "A user with this email already exists" }, { status: 400 });
    }
  }

  // Employee link validation
  if (data.employeeId) {
    const employee = await db.employee.findUnique({
      where: { id: data.employeeId },
      select: { id: true, user: { select: { id: true } } },
    });
    if (!employee) {
      return NextResponse.json({ error: "Employee not found" }, { status: 400 });
    }
    if (employee.user && employee.user.id !== id) {
      return NextResponse.json(
        { error: "This employee is already linked to another user" },
        { status: 400 }
      );
    }
  }

  // Lockout protection: cannot deactivate or demote the last active super admin
  const becomesInactive = data.isActive === false;
  const changesAwayFromSuperAdmin =
    data.role !== undefined && data.role !== SUPER_ADMIN_KEY && existing.role === SUPER_ADMIN_KEY;
  if ((becomesInactive || changesAwayFromSuperAdmin) && (await isLastActiveSuperAdmin(id))) {
    return NextResponse.json(
      { error: "This is the last active super admin. Create another super admin first." },
      { status: 400 }
    );
  }

  // Validate + serialize permission overrides (unknown modules are dropped)
  let permissionsJson: string | null | undefined;
  if (data.permissions !== undefined) {
    if (data.permissions === null) {
      permissionsJson = null; // reset to role defaults
    } else {
      const cleaned: CustomPermissions = {};
      for (const key of MODULE_KEYS) {
        if (key in data.permissions) {
          cleaned[key] = normalizeModulePermissions(data.permissions[key]);
        }
      }
      permissionsJson = serializePermissions(cleaned);
    }
  }

  const updateData: {
    name?: string;
    nameMy?: string | null;
    email?: string;
    role?: string;
    isActive?: boolean;
    permissions?: string | null;
    passwordHash?: string;
    employeeId?: string | null;
  } = {};
  if (data.name !== undefined) updateData.name = data.name;
  if (data.nameMy !== undefined) updateData.nameMy = data.nameMy || null;
  if (data.email !== undefined) updateData.email = data.email;
  if (data.role) updateData.role = data.role;
  if (data.isActive !== undefined) updateData.isActive = data.isActive;
  if (permissionsJson !== undefined) updateData.permissions = permissionsJson;
  if (data.newPassword) {
    updateData.passwordHash = await bcrypt.hash(data.newPassword, 10);
  }
  if (data.employeeId !== undefined) updateData.employeeId = data.employeeId || null;

  if (Object.keys(updateData).length === 0) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  try {
    const user = await db.user.update({ where: { id }, data: updateData, select: SELECT });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "UPDATE",
      entity: "User",
      entityId: id,
      detail: `Updated user "${user.name}" (${user.email}) — role: ${user.role}${
        data.permissions !== undefined ? ", permissions" : ""
      }${data.newPassword ? ", password reset" : ""}`,
    });

    const roleRow = await db.role.findUnique({ where: { key: user.role }, select: { name: true } });
    return NextResponse.json({ user: serializeUser(user, roleRow?.name) });
  } catch (e) {
    console.error("PUT /api/users/:id failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}

// DELETE /api/users/:id
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth(["SUPER_ADMIN"]);
  if (error) return error;
  const { id } = await params;

  if (id === session.userId) {
    return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
  }

  const existing = await db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (await isLastActiveSuperAdmin(id)) {
    return NextResponse.json(
      { error: "This is the last active super admin. Create another super admin first." },
      { status: 400 }
    );
  }

  try {
    // Notifications are required-linked; clear them first, then delete.
    await db.notification.deleteMany({ where: { userId: id } });
    await db.user.delete({ where: { id } });

    await logAudit({
      userId: session.userId,
      userName: session.name,
      action: "DELETE",
      entity: "User",
      entityId: id,
      detail: `Deleted user "${existing.name}" (${existing.email})`,
    });

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("DELETE /api/users/:id failed", e);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
