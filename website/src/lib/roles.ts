// Role helpers — system role seeding, DB matrix lookup, key slugification
// and safety guards used by the Users / Roles APIs.
import { cache } from "react";
import { db } from "@/lib/db";
import {
  DEFAULT_ROLE_MODULES,
  parseRolePermissions,
  type RoleMatrix,
} from "@/lib/permissions";

export const SUPER_ADMIN_KEY = "SUPER_ADMIN";

type SystemRoleDef = {
  key: string;
  name: string;
  nameMy: string;
  description: string;
};

// Mirrors DEFAULT_ROLE_MODULES — the matrix itself is stored per role in the DB.
export const SYSTEM_ROLE_DEFS: SystemRoleDef[] = [
  { key: "SUPER_ADMIN", name: "Super Admin", nameMy: "ပင်တိုင်စီမံခန့်ခွဲသူ", description: "Full access to every module and settings. Cannot be edited or deleted." },
  { key: "ADMIN", name: "Admin", nameMy: "စီမံခန့်ခွဲသူ", description: "Manages their company's people, attendance, payroll and more." },
  { key: "HR", name: "HR", nameMy: "လူ့စွမ်းအားအရင်းအမြစ်", description: "HR operations — employees, leave, recruitment, training." },
  { key: "MANAGER", name: "Manager", nameMy: "မန်နေဂျာ", description: "Team lead — view-only across team modules." },
  { key: "EMPLOYEE", name: "Employee", nameMy: "ဝန်ထမ်း", description: "Self-service — attendance, leave, documents, announcements." },
];

/**
 * Upsert the 5 system roles. `update` is intentionally empty so that
 * permission edits made by a super admin are never clobbered.
 */
export async function ensureSystemRoles(): Promise<void> {
  for (const def of SYSTEM_ROLE_DEFS) {
    const matrix = (DEFAULT_ROLE_MODULES[def.key] ?? {}) as Partial<RoleMatrix>;
    await db.role.upsert({
      where: { key: def.key },
      update: {},
      create: {
        key: def.key,
        name: def.name,
        nameMy: def.nameMy,
        description: def.description,
        isSystem: true,
        permissions: JSON.stringify(matrix),
      },
    });
  }
}

/** Load a role's display metadata + saved permission matrix from DB (cached per request). */
export const getRoleByKey = cache(async (key: string) => {
  try {
    return await db.role.findUnique({
      where: { key },
      select: { name: true, nameMy: true, permissions: true },
    });
  } catch {
    return null;
  }
});

/** Load a role's saved permission matrix from the DB (null when unknown). */
export async function getRoleMatrix(key: string): Promise<RoleMatrix | null> {
  const role = await getRoleByKey(key);
  if (!role) return null;
  return parseRolePermissions(role.permissions);
}

/** Whether the given key maps to an existing role (system or custom). */
export async function isValidRoleKey(key: string): Promise<boolean> {
  const role = await db.role.findUnique({ where: { key }, select: { id: true } });
  return !!role;
}

/** "Payroll Officer" → "PAYROLL_OFFICER" (also strips non-ascii). */
export function slugifyRoleKey(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
  return base || "ROLE";
}

/** Find a unique key for a new role by appending _2, _3 … when needed. */
export async function uniqueRoleKey(name: string): Promise<string> {
  const base = slugifyRoleKey(name);
  let key = base;
  let n = 2;
  while (await db.role.findUnique({ where: { key }, select: { id: true } })) {
    key = `${base}_${n}`;
    n += 1;
  }
  return key;
}

/** True when this user is the only active SUPER_ADMIN (lockout protection). */
export async function isLastActiveSuperAdmin(userId: string): Promise<boolean> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, isActive: true },
  });
  if (!user || user.role !== SUPER_ADMIN_KEY || !user.isActive) return false;
  const count = await db.user.count({
    where: { role: SUPER_ADMIN_KEY, isActive: true },
  });
  return count <= 1;
}

/** Number of active SUPER_ADMIN accounts. */
export async function activeSuperAdminCount(): Promise<number> {
  return db.user.count({ where: { role: SUPER_ADMIN_KEY, isActive: true } });
}
