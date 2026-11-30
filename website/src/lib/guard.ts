// Server-side access context: session + dynamic module RBAC + 3-tier hierarchical scoping.
// Tiers:
//   1. SUPER_ADMIN — All companies, or selected company subtree (parent -> parent + children; child -> child only)
//   2. ADMIN / HR  — Strictly pinned to own company subtree (fail-closed if unlinked)
//   3. Staff / Normal Roles (EMPLOYEE, MANAGER, custom) — Strictly pinned to own department (fail-closed if unlinked)
import { cache } from "react";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession, type SessionPayload } from "@/lib/auth";
import {
  canCreateModule,
  canDeleteModule,
  canManageModule,
  canUpdateModule,
  canViewModule,
  parsePermissions,
  type CustomPermissions,
  type ModuleKey,
  type PermissionAction,
  type RoleMatrix,
} from "@/lib/permissions";
import { getRoleMatrix } from "@/lib/roles";

export type AccessTier = "SUPER_ADMIN" | "COMPANY" | "DEPARTMENT";

export type AccessContext = {
  session: SessionPayload;
  role: string;
  tier: AccessTier;
  permissions: CustomPermissions | null;
  /** Saved permission matrix of the user's role (from the Role table). */
  rolePermissions: RoleMatrix | null;
  /** SUPER_ADMIN sees the whole group or any selected company subtree. */
  isSuperAdmin: boolean;
  /** Company the user belongs to via employee → department (null when unresolvable). */
  companyId: string | null;
  /** Department the user belongs to via employee (null when unresolvable). */
  departmentId: string | null;
  /** Linked employee ID (null when unlinked). */
  employeeId: string | null;
};

const COMPANY_WIDE_ROLES = new Set(["ADMIN", "HR"]);

/**
 * Load the full access context for the current request.
 * Returns null when there is no valid session.
 */
export const getAccessContext = cache(async (): Promise<AccessContext | null> => {
  const session = await getSession();
  if (!session) return null;

  const user = await db.user.findUnique({
    where: { id: session.userId },
    select: {
      role: true,
      isActive: true,
      permissions: true,
      employeeId: true,
      employee: {
        select: {
          id: true,
          departmentId: true,
          department: { select: { companyId: true } },
        },
      },
    },
  });

  if (!user || !user.isActive) return null;

  const rolePermissions = await getRoleMatrix(user.role);
  const isSuperAdmin = user.role === "SUPER_ADMIN";
  const tier: AccessTier = isSuperAdmin
    ? "SUPER_ADMIN"
    : COMPANY_WIDE_ROLES.has(user.role)
      ? "COMPANY"
      : "DEPARTMENT";

  return {
    session,
    role: user.role,
    tier,
    permissions: parsePermissions(user.permissions),
    rolePermissions,
    isSuperAdmin,
    companyId: user.employee?.department?.companyId ?? null,
    departmentId: user.employee?.departmentId ?? null,
    employeeId: user.employee?.id ?? user.employeeId ?? null,
  };
});

/**
 * Page guard: returns the access context when the user may use the module,
 * otherwise null (pages redirect to /dashboard).
 */
export async function guardModule(
  module: ModuleKey,
  level: PermissionAction | "manage" = "view"
): Promise<AccessContext | null> {
  const ctx = await getAccessContext();
  if (!ctx) return null;
  let allowed = false;
  if (level === "manage") {
    allowed = canManageModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
  } else if (level === "create") {
    allowed = canCreateModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
  } else if (level === "update") {
    allowed = canUpdateModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
  } else if (level === "delete") {
    allowed = canDeleteModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
  } else {
    allowed = canViewModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
  }
  return allowed ? ctx : null;
}

export function canView(ctx: AccessContext, module: ModuleKey): boolean {
  return canViewModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
}

export function canCreate(ctx: AccessContext, module: ModuleKey): boolean {
  return canCreateModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
}

export function canUpdate(ctx: AccessContext, module: ModuleKey): boolean {
  return canUpdateModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
}

export function canDelete(ctx: AccessContext, module: ModuleKey): boolean {
  return canDeleteModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
}

export function canManage(ctx: AccessContext, module: ModuleKey): boolean {
  return canManageModule(ctx.role, module, ctx.permissions, ctx.rolePermissions);
}

// ─── 3-Tier Hierarchical Company & Department Scope ──────────────────

export type CompanyScope = {
  /** null → unrestricted (SUPER_ADMIN "All companies"). Otherwise root company id of the active subtree. */
  companyId: string | null;
  /** Resolved list of allowed company IDs (null = unrestricted all companies; [] = fail-closed empty). */
  companyIds: string[] | null;
  /** Non-null for DEPARTMENT-tier users (staff / normal user roles). */
  departmentId: string | null;
  /** Resolved employeeId of caller. */
  employeeId: string | null;
  tier: AccessTier;
  isSuperAdmin: boolean;
  /** True when SUPER_ADMIN has "All companies" selected. */
  isGroupWide: boolean;
  /** True when a non-superadmin lacks a resolvable company/department (fail-closed). */
  denied: boolean;
};

/** All company ids in a company subtree (itself + all descendant children, never parent or siblings). */
export async function collectCompanySubtreeIds(rootId: string): Promise<string[]> {
  const ids: string[] = [rootId];
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    const children = await db.company.findMany({
      where: { parentId: current },
      select: { id: true },
    });
    for (const child of children) {
      if (!ids.includes(child.id)) {
        ids.push(child.id);
        queue.push(child.id);
      }
    }
  }
  return ids;
}

/** Extract requested company scope from ?companyId= or X-Company-Scope header. */
export function readRequestedCompanyId(req: NextRequest): string | null {
  const q = req.nextUrl.searchParams.get("companyId")?.trim();
  if (q) return q;
  const h = req.headers.get("x-company-scope")?.trim();
  return h || null;
}

/**
 * Resolve which company/department data the requester may access:
 * - SUPER_ADMIN:
 *     • All companies ("__all__" / "all" / null) → unrestricted (companyIds = null)
 *     • Parent company selected → [parent, ...allChildCompanies]
 *     • Child company selected → [child, ...itsOwnChildren] (NEVER parent or siblings)
 * - ADMIN / HR (COMPANY tier):
 *     • Strictly own company subtree. Fail-closed (companyIds = []) if unlinked.
 * - Normal Staff / User roles (DEPARTMENT tier):
 *     • Strictly own departmentId (+ own companyId). Fail-closed if unlinked.
 */
export async function resolveCompanyScope(
  ctx: AccessContext,
  requestedCompanyId?: string | null
): Promise<CompanyScope> {
  if (ctx.isSuperAdmin) {
    const requested = requestedCompanyId?.trim() || null;
    if (!requested || requested === "all" || requested === "__all__") {
      return {
        companyId: null,
        companyIds: null,
        departmentId: null,
        employeeId: ctx.employeeId,
        tier: "SUPER_ADMIN",
        isSuperAdmin: true,
        isGroupWide: true,
        denied: false,
      };
    }

    const company = await db.company.findUnique({
      where: { id: requested },
      select: { id: true },
    });
    if (!company) {
      // Unknown company ID requested → fail closed rather than leaking all companies
      return {
        companyId: requested,
        companyIds: [],
        departmentId: null,
        employeeId: ctx.employeeId,
        tier: "SUPER_ADMIN",
        isSuperAdmin: true,
        isGroupWide: false,
        denied: true,
      };
    }

    const subtree = await collectCompanySubtreeIds(company.id);
    return {
      companyId: company.id,
      companyIds: subtree,
      departmentId: null,
      employeeId: ctx.employeeId,
      tier: "SUPER_ADMIN",
      isSuperAdmin: true,
      isGroupWide: false,
      denied: false,
    };
  }

  // Tier 2: ADMIN / HR — company-scoped (fail-closed if unlinked)
  if (ctx.tier === "COMPANY") {
    if (!ctx.companyId) {
      return {
        companyId: null,
        companyIds: [],
        departmentId: null,
        employeeId: ctx.employeeId,
        tier: "COMPANY",
        isSuperAdmin: false,
        isGroupWide: false,
        denied: true,
      };
    }
    const subtree = await collectCompanySubtreeIds(ctx.companyId);
    return {
      companyId: ctx.companyId,
      companyIds: subtree,
      departmentId: null,
      employeeId: ctx.employeeId,
      tier: "COMPANY",
      isSuperAdmin: false,
      isGroupWide: false,
      denied: false,
    };
  }

  // Tier 3: Normal staff / user roles — strictly department-scoped (fail-closed if unlinked)
  if (!ctx.departmentId || !ctx.companyId) {
    return {
      companyId: ctx.companyId,
      companyIds: [],
      departmentId: null,
      employeeId: ctx.employeeId,
      tier: "DEPARTMENT",
      isSuperAdmin: false,
      isGroupWide: false,
      denied: true,
    };
  }

  return {
    companyId: ctx.companyId,
    companyIds: [ctx.companyId],
    departmentId: ctx.departmentId,
    employeeId: ctx.employeeId,
    tier: "DEPARTMENT",
    isSuperAdmin: false,
    isGroupWide: false,
    denied: false,
  };
}

/**
 * Unified API Route Guard: enforces authentication, dynamic RBAC (Role DB matrix + per-user overrides),
 * and 3-tier hierarchical scoping in a single call.
 */
export async function requireApiAccess(
  req: NextRequest,
  module: ModuleKey,
  action: PermissionAction | "manage" = "view"
): Promise<
  | { ctx: AccessContext; scope: CompanyScope; error: null }
  | { ctx: null; scope: null; error: NextResponse }
> {
  const ctx = await getAccessContext();
  if (!ctx) {
    return { ctx: null, scope: null, error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  let allowed = false;
  if (action === "manage") allowed = canManage(ctx, module);
  else if (action === "create") allowed = canCreate(ctx, module);
  else if (action === "update") allowed = canUpdate(ctx, module);
  else if (action === "delete") allowed = canDelete(ctx, module);
  else allowed = canView(ctx, module);

  if (!allowed) {
    return { ctx: null, scope: null, error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const scope = await resolveCompanyScope(ctx, readRequestedCompanyId(req));
  return { ctx, scope, error: null };
}

// ─── Reusable Prisma Scope Where Builders ────────────────────────────

const IMPOSSIBLE_ID = "__scope_denied__";

/** Prisma where-clause filtering Employees to the caller's 3-tier scope. */
export function employeeScopeWhere(scope: CompanyScope): Record<string, unknown> {
  if (scope.denied) return { id: IMPOSSIBLE_ID };
  if (scope.tier === "DEPARTMENT") {
    return scope.departmentId ? { departmentId: scope.departmentId } : { id: IMPOSSIBLE_ID };
  }
  if (scope.companyIds === null) return {};
  if (scope.companyIds.length === 0) return { id: IMPOSSIBLE_ID };
  return { department: { companyId: { in: scope.companyIds } } };
}

/** Prisma where-clause filtering Employee-owned records (Attendance, Leave, Payroll, etc.). */
export function employeeRelationScopeWhere(scope: CompanyScope): Record<string, unknown> {
  const empWhere = employeeScopeWhere(scope);
  if (Object.keys(empWhere).length === 0) return {};
  return { employee: empWhere };
}

/** Prisma where-clause filtering Departments to the caller's 3-tier scope. */
export async function departmentScopeWhere(
  scope: CompanyScope
): Promise<Record<string, unknown>> {
  if (scope.denied) return { id: IMPOSSIBLE_ID };
  if (scope.tier === "DEPARTMENT") {
    return scope.departmentId ? { id: scope.departmentId } : { id: IMPOSSIBLE_ID };
  }
  if (scope.companyIds === null) return {};
  if (scope.companyIds.length === 0) return { id: IMPOSSIBLE_ID };
  return { companyId: { in: scope.companyIds } };
}

/** Prisma where-clause filtering Companies to the caller's scope (subtree only, never parent). */
export async function companyScopeWhere(
  scope: CompanyScope
): Promise<Record<string, unknown>> {
  if (scope.denied) return { id: IMPOSSIBLE_ID };
  if (scope.companyIds === null) return {};
  if (scope.companyIds.length === 0) return { id: IMPOSSIBLE_ID };
  return { id: { in: scope.companyIds } };
}

/**
 * Prisma where-clause for models with an optional direct `companyId`
 * (Asset, DocumentFile, Announcement, Shift, Training, PayrollPeriod, Holiday, LeaveType, Driver, AuditLog).
 * Also allows records linked to an employee inside the scope when `includeEmployeeRelation` is true.
 */
export function companyEntityScopeWhere(
  scope: CompanyScope,
  options?: { includeEmployeeRelation?: boolean; includeDepartmentId?: boolean }
): Record<string, unknown> {
  if (scope.denied) return { id: IMPOSSIBLE_ID };
  if (scope.companyIds === null) return {};
  if (scope.companyIds.length === 0) return { id: IMPOSSIBLE_ID };

  if (scope.tier === "DEPARTMENT") {
    const orClauses: Record<string, unknown>[] = [];
    if (options?.includeDepartmentId && scope.departmentId) {
      orClauses.push({ departmentId: scope.departmentId });
    }
    if (options?.includeEmployeeRelation && scope.departmentId) {
      orClauses.push({ employee: { departmentId: scope.departmentId } });
    }
    if (orClauses.length > 0) return { OR: orClauses };
    // Company-wide resources visible to staff in that company (e.g. Announcements, Holidays, Shifts)
    return { companyId: { in: scope.companyIds } };
  }

  if (options?.includeEmployeeRelation) {
    return {
      OR: [
        { companyId: { in: scope.companyIds } },
        { employee: { department: { companyId: { in: scope.companyIds } } } },
      ],
    };
  }

  return { companyId: { in: scope.companyIds } };
}
