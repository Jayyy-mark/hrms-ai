// Module permissions — per-role and per-user module access levels.
// Granular CRUD: view, create, update, delete (or none / no access).
// A user without a saved override inherits the permissions of their role.

export const MODULE_KEYS = [
  "employees",
  "departments",
  "positions",
  "companies",
  "attendance",
  "leave",
  "shifts",
  "payroll",
  "recruitment",
  "performance",
  "training",
  "documents",
  "assets",
  "assetRequests",
  "announcements",
  "reports",
  "auditLogs",
  "settings",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export type PermissionAction = "view" | "create" | "update" | "delete";
export const PERMISSION_ACTIONS: PermissionAction[] = ["view", "create", "update", "delete"];

export type ModulePermissions = {
  view: boolean;
  create: boolean;
  update: boolean;
  delete: boolean;
};

/** Full permission matrix for a role as stored in the Role table. */
export type RoleMatrix = Record<ModuleKey, ModulePermissions>;

/** Per-user permission overrides as stored in User.permissions. */
export type CustomPermissions = Partial<Record<ModuleKey, Partial<ModulePermissions>>>;

/** Backward-compatibility alias for legacy level checks ("none" | "view" | "manage"). */
export type ModuleLevel = "none" | "view" | "manage" | "create" | "update" | "delete";
export const MODULE_LEVELS: PermissionAction[] = ["view", "create", "update", "delete"];

/** Human labels used on the Users & Permissions page (i18n key: modules.<key>). */
export const MODULE_I18N_KEYS: Record<ModuleKey, string> = {
  employees: "nav.employees",
  departments: "nav.departments",
  positions: "nav.positions",
  companies: "nav.companies",
  attendance: "nav.attendance",
  leave: "nav.leave",
  shifts: "nav.shifts",
  payroll: "nav.payroll",
  recruitment: "nav.recruitment",
  performance: "nav.performance",
  training: "nav.training",
  documents: "nav.documents",
  assets: "nav.assets",
  assetRequests: "nav.assetrequests",
  announcements: "nav.announcements",
  reports: "nav.reports",
  auditLogs: "nav.auditlogs",
  settings: "nav.settings",
};

export function emptyModulePermissions(): ModulePermissions {
  return { view: false, create: false, update: false, delete: false };
}

export function fullModulePermissions(): ModulePermissions {
  return { view: true, create: true, update: true, delete: true };
}

export function viewOnlyModulePermissions(): ModulePermissions {
  return { view: true, create: false, update: false, delete: false };
}

export function emptyMatrix(): RoleMatrix {
  return Object.fromEntries(MODULE_KEYS.map((k) => [k, emptyModulePermissions()])) as RoleMatrix;
}

export function fullMatrix(): RoleMatrix {
  return Object.fromEntries(MODULE_KEYS.map((k) => [k, fullModulePermissions()])) as RoleMatrix;
}

/** Normalize legacy string values ("manage" | "view" | "none") or arrays or objects into ModulePermissions. */
export function normalizeModulePermissions(val: unknown): ModulePermissions {
  if (!val) return emptyModulePermissions();
  if (val === "manage") return fullModulePermissions();
  if (val === "view") return viewOnlyModulePermissions();
  if (val === "none") return emptyModulePermissions();
  if (val === "create") return { view: true, create: true, update: false, delete: false };
  if (val === "update") return { view: true, create: false, update: true, delete: false };
  if (val === "delete") return { view: true, create: false, update: false, delete: true };

  if (Array.isArray(val)) {
    const hasView = val.includes("view");
    const hasCreate = val.includes("create");
    const hasUpdate = val.includes("update");
    const hasDelete = val.includes("delete");
    return {
      view: hasView || hasCreate || hasUpdate || hasDelete,
      create: hasCreate,
      update: hasUpdate,
      delete: hasDelete,
    };
  }

  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const view = Boolean(obj.view);
    const create = Boolean(obj.create);
    const update = Boolean(obj.update);
    const del = Boolean(obj.delete);
    return {
      view: view || create || update || del,
      create,
      update,
      delete: del,
    };
  }

  return emptyModulePermissions();
}

/** Parse the JSON stored on Role.permissions. */
export function parseRolePermissions(json: string | null | undefined): RoleMatrix | null {
  if (!json || !json.trim()) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const out = emptyMatrix();
    let hasAny = false;
    for (const key of MODULE_KEYS) {
      if (key in raw) {
        out[key] = normalizeModulePermissions(raw[key]);
        hasAny = true;
      }
    }
    return hasAny ? out : null;
  } catch {
    return null;
  }
}

/** Serialize a complete role matrix (every module key present). */
export function serializeRolePermissions(matrix: RoleMatrix): string {
  const cleaned: Record<string, ModulePermissions> = {};
  for (const key of MODULE_KEYS) {
    cleaned[key] = matrix[key] ?? emptyModulePermissions();
  }
  return JSON.stringify(cleaned);
}

function defaults(map: Partial<Record<ModuleKey, ModulePermissions>>): RoleMatrix {
  const base = emptyMatrix();
  return { ...base, ...map };
}

/** Default module access per role — mirrors system roles. */
export const DEFAULT_ROLE_MODULES: Record<string, RoleMatrix> = {
  SUPER_ADMIN: fullMatrix(),
  ADMIN: fullMatrix(),
  HR: defaults({
    employees: fullModulePermissions(),
    departments: fullModulePermissions(),
    positions: fullModulePermissions(),
    companies: fullModulePermissions(),
    attendance: fullModulePermissions(),
    leave: fullModulePermissions(),
    shifts: fullModulePermissions(),
    payroll: fullModulePermissions(),
    recruitment: fullModulePermissions(),
    performance: fullModulePermissions(),
    training: fullModulePermissions(),
    documents: fullModulePermissions(),
    assets: fullModulePermissions(),
    assetRequests: fullModulePermissions(),
    announcements: fullModulePermissions(),
    reports: fullModulePermissions(),
    auditLogs: emptyModulePermissions(),
    settings: emptyModulePermissions(),
  }),
  MANAGER: defaults({
    employees: viewOnlyModulePermissions(),
    departments: viewOnlyModulePermissions(),
    positions: viewOnlyModulePermissions(),
    companies: viewOnlyModulePermissions(),
    attendance: viewOnlyModulePermissions(),
    leave: viewOnlyModulePermissions(),
    recruitment: viewOnlyModulePermissions(),
    performance: viewOnlyModulePermissions(),
    documents: viewOnlyModulePermissions(),
    assetRequests: viewOnlyModulePermissions(),
    announcements: viewOnlyModulePermissions(),
  }),
  EMPLOYEE: defaults({
    attendance: viewOnlyModulePermissions(),
    leave: viewOnlyModulePermissions(),
    documents: viewOnlyModulePermissions(),
    assetRequests: viewOnlyModulePermissions(),
    announcements: viewOnlyModulePermissions(),
  }),
};

/** Parse the JSON stored on User.permissions. Returns null when inheriting role defaults. */
export function parsePermissions(json: string | null | undefined): CustomPermissions | null {
  if (!json || !json.trim()) return null;
  try {
    const raw = JSON.parse(json) as Record<string, unknown>;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const out: CustomPermissions = {};
    for (const key of MODULE_KEYS) {
      if (key in raw) {
        out[key] = normalizeModulePermissions(raw[key]);
      }
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function serializePermissions(perms: CustomPermissions): string {
  const cleaned: Record<string, ModulePermissions> = {};
  for (const key of MODULE_KEYS) {
    const p = perms[key];
    if (p) cleaned[key] = normalizeModulePermissions(p);
  }
  return JSON.stringify(cleaned);
}

/**
 * Checks if a specific action (view | create | update | delete) is granted for a module.
 * Priority: user override → role's saved matrix (DB) → system role defaults.
 */
export function hasModulePermission(
  role: string,
  key: ModuleKey,
  action: PermissionAction,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  if (role === "SUPER_ADMIN") return true;

  const override = custom?.[key];
  if (override && action in override) {
    return Boolean(override[action]);
  }

  const fromRole = rolePerms?.[key];
  if (fromRole && action in fromRole) {
    return Boolean(fromRole[action]);
  }

  const defaultRole = DEFAULT_ROLE_MODULES[role]?.[key];
  if (defaultRole && action in defaultRole) {
    return Boolean(defaultRole[action]);
  }

  return false;
}

export function canViewModule(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  return (
    hasModulePermission(role, key, "view", custom, rolePerms) ||
    hasModulePermission(role, key, "create", custom, rolePerms) ||
    hasModulePermission(role, key, "update", custom, rolePerms) ||
    hasModulePermission(role, key, "delete", custom, rolePerms)
  );
}

export function canCreateModule(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  return hasModulePermission(role, key, "create", custom, rolePerms);
}

export function canUpdateModule(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  return hasModulePermission(role, key, "update", custom, rolePerms);
}

export function canDeleteModule(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  return hasModulePermission(role, key, "delete", custom, rolePerms);
}

export function canManageModule(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  if (role === "SUPER_ADMIN") return true;
  return (
    hasModulePermission(role, key, "create", custom, rolePerms) ||
    hasModulePermission(role, key, "update", custom, rolePerms) ||
    hasModulePermission(role, key, "delete", custom, rolePerms)
  );
}

/**
 * Backward compatibility: returns "manage" if user can create/update/delete,
 * "view" if user can view, or "none".
 */
export function moduleLevel(
  role: string,
  key: ModuleKey,
  custom?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): ModuleLevel {
  if (canManageModule(role, key, custom, rolePerms)) return "manage";
  if (canViewModule(role, key, custom, rolePerms)) return "view";
  return "none";
}
