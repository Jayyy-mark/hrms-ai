import {
  LayoutDashboard,
  Users,
  Building2,
  Building,
  ShieldCheck,
  Briefcase,
  Clock,
  CalendarDays,
  CalendarRange,
  Wallet,
  UserPlus,
  Target,
  GraduationCap,
  FileText,
  Package,
  Car,
  Megaphone,
  BarChart3,
  Settings,
  ScrollText,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/constants";
import { canViewModule, type CustomPermissions, type ModuleKey, type RoleMatrix } from "@/lib/permissions";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  roles: Role[] | "ALL";
  badgeKey?: "pendingLeaves";
  /** When set, access is resolved from the user's module permissions (role defaults + overrides). */
  module?: ModuleKey;
};

export type NavSection = { title: string; items: NavItem[] };

const ALL: Role[] | "ALL" = "ALL";
const MANAGEMENT: Role[] = ["SUPER_ADMIN", "ADMIN", "HR"];
const LEADERS: Role[] = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"];

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: ALL },
    ],
  },
  {
    title: "Organization",
    items: [
      { label: "Employees", href: "/dashboard/employees", icon: Users, roles: LEADERS, module: "employees" },
      { label: "Companies", href: "/dashboard/companies", icon: Building, roles: LEADERS, module: "companies" },
      { label: "Departments", href: "/dashboard/departments", icon: Building2, roles: LEADERS, module: "departments" },
      { label: "Positions", href: "/dashboard/positions", icon: Briefcase, roles: LEADERS, module: "positions" },
    ],
  },
  {
    title: "Time & Attendance",
    items: [
      { label: "Attendance", href: "/dashboard/attendance", icon: Clock, roles: ALL, module: "attendance" },
      { label: "Leave", href: "/dashboard/leave", icon: CalendarDays, roles: ALL, module: "leave" },
      { label: "Shifts & Holidays", href: "/dashboard/shifts", icon: CalendarRange, roles: MANAGEMENT, module: "shifts" },
    ],
  },
  {
    title: "People Ops",
    items: [
      { label: "Payroll", href: "/dashboard/payroll", icon: Wallet, roles: MANAGEMENT, module: "payroll" },
      { label: "Recruitment", href: "/dashboard/recruitment", icon: UserPlus, roles: LEADERS, module: "recruitment" },
      { label: "Performance", href: "/dashboard/performance", icon: Target, roles: LEADERS, module: "performance" },
      { label: "Training", href: "/dashboard/training", icon: GraduationCap, roles: MANAGEMENT, module: "training" },
    ],
  },
  {
    title: "Resources",
    items: [
      { label: "Documents", href: "/dashboard/documents", icon: FileText, roles: ALL, module: "documents" },
      { label: "Assets", href: "/dashboard/assets", icon: Package, roles: MANAGEMENT, module: "assets" },
      { label: "Asset Requests", href: "/dashboard/asset-requests", icon: Car, roles: ALL, module: "assetRequests" },
      { label: "Announcements", href: "/dashboard/announcements", icon: Megaphone, roles: ALL, module: "announcements" },
    ],
  },
  {
    title: "System",
    items: [
      { label: "Reports", href: "/dashboard/reports", icon: BarChart3, roles: MANAGEMENT, module: "reports" },
      { label: "Audit Logs", href: "/dashboard/audit-logs", icon: ScrollText, roles: ["SUPER_ADMIN", "ADMIN"], module: "auditLogs" },
      { label: "Settings", href: "/dashboard/settings", icon: Settings, roles: ["SUPER_ADMIN", "ADMIN"], module: "settings" },
      { label: "Users", href: "/dashboard/users", icon: UserCog, roles: ["SUPER_ADMIN"] },
      { label: "Roles & Permissions", href: "/dashboard/roles", icon: ShieldCheck, roles: ["SUPER_ADMIN"] },
    ],
  },
];

/**
 * Whether a nav item is visible for the given user.
 * Module-backed items honor per-user permission overrides and the role's
 * saved permission matrix; everything else falls back to the static role list.
 */
export function canAccess(
  role: string,
  item: NavItem,
  permissions?: CustomPermissions | null,
  rolePerms?: RoleMatrix | null
): boolean {
  if (item.module) {
    return canViewModule(role, item.module, permissions ?? null, rolePerms ?? null);
  }
  if (item.roles === "ALL") return true;
  return item.roles.includes(role as Role);
}

/** Kept for convenience — legacy role-only check. */
export function canAccessRoles(role: string, roles: Role[] | "ALL"): boolean {
  if (roles === "ALL") return true;
  return roles.includes(role as Role);
}
