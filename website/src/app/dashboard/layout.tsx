import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { parsePermissions, parseRolePermissions } from "@/lib/permissions";
import { getRoleByKey } from "@/lib/roles";
import { db } from "@/lib/db";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  // Always clear stale/deactivated/revoked cookies via route handler so /login never loops back to /dashboard.
  if (!session) redirect("/api/auth/logout");

  const [settings, user, companies, initialRoleRecord] = await Promise.all([
    getSettings(),
    db.user.findUnique({
      where: { id: session.userId },
      select: {
        name: true,
        nameMy: true,
        role: true,
        isActive: true,
        permissions: true,
        employee: {
          select: {
            id: true,
            photoUrl: true,
            department: { select: { companyId: true } },
          },
        },
      },
    }),
    db.company.findMany({
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, nameMy: true, code: true, parentId: true },
    }),
    // Role record for nav filtering + display name (handles custom roles).
    getRoleByKey(session.role),
  ]);

  // Clear stale/deactivated session cookie via route handler so /login won't loop back.
  if (!user || !user.isActive) redirect("/api/auth/logout");

  const roleRecord =
    user.role !== session.role ? await getRoleByKey(user.role) : initialRoleRecord;

  const isSuperAdmin = user.role === "SUPER_ADMIN";
  const ownCompanyId = user.employee?.department?.companyId ?? null;

  // Company options for the scope select: superadmin sees the whole group,
  // everyone else is pinned to their own company (the select stays hidden).
  const scopeCompanies = isSuperAdmin
    ? companies
    : companies.filter((c) => c.id === ownCompanyId);

  return (
    <AppShell
      user={{
        name: user.name,
        nameMy: user.nameMy,
        email: session.email,
        role: user.role,
        roleName: roleRecord?.name ?? undefined,
        photoUrl: user.employee?.photoUrl ?? null,
        employeeId: user.employee?.id ?? null,
        permissions: parsePermissions(user.permissions),
        rolePermissions: parseRolePermissions(roleRecord?.permissions),
        isSuperAdmin,
        companyId: ownCompanyId,
      }}
      branding={{
        siteName: settings.siteName,
        siteNameMy: settings.siteNameMy,
        smallLogoUrl: settings.smallLogoUrl,
      }}
      companies={scopeCompanies}
    >
      {children}
    </AppShell>
  );
}
