// Universal RBAC + 3-tier Company/Department-Scoped Global Search API.
// Uses OpenSearch when available for fast cross-module search, with automatic Prisma fallback.
import { NextRequest, NextResponse } from "next/server";
import { containsText, db } from "@/lib/db";
import {
  canView,
  companyEntityScopeWhere,
  companyScopeWhere,
  departmentScopeWhere,
  employeeScopeWhere,
  getAccessContext,
  readRequestedCompanyId,
  resolveCompanyScope,
} from "@/lib/guard";
import { MODULE_KEYS, type ModuleKey } from "@/lib/permissions";
import { queryOpenSearch, type GlobalSearchHit } from "@/lib/opensearch";

// GET /api/search?q=keyword&companyId=...
export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 1) {
    return NextResponse.json({ results: [], engine: "none" });
  }

  const scope = await resolveCompanyScope(ctx, readRequestedCompanyId(req));
  if (scope.denied) {
    return NextResponse.json({ results: [], engine: "scoped_empty" });
  }

  const allowedModules = MODULE_KEYS.filter((m) => canView(ctx, m)) as ModuleKey[];
  if (allowedModules.length === 0) {
    return NextResponse.json({ results: [], engine: "rbac_empty" });
  }

  // 1. Try OpenSearch first (fast cross-module full-text search with RBAC + 3-tier filters)
  const osHits = await queryOpenSearch({ q, allowedModules, scope, limit: 30 });
  if (osHits !== null) {
    return NextResponse.json({ results: osHits, engine: "opensearch" });
  }

  // 2. Graceful Prisma fallback respecting identical RBAC + 3-tier scope rules
  const allowedSet = new Set<ModuleKey>(allowedModules);
  const like = containsText(q);
  const empWhere = employeeScopeWhere(scope);
  const deptWhere = await departmentScopeWhere(scope);
  const compWhere = await companyScopeWhere(scope);

  const [
    employees,
    departments,
    companies,
    positions,
    documents,
    assets,
    announcements,
    jobOpenings,
    trainings,
    payrollPeriods,
    shifts,
  ] = await Promise.all([
    allowedSet.has("employees")
      ? db.employee.findMany({
          where: {
            isDeleted: false,
            ...empWhere,
            OR: [
              { firstName: like },
              { lastName: like },
              { fullNameMy: like },
              { employeeNo: like },
              { email: like },
            ],
          },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            employeeNo: true,
            position: { select: { title: true } },
            department: { select: { name: true } },
          },
          take: 6,
          orderBy: { employeeNo: "asc" },
        })
      : Promise.resolve([]),
    allowedSet.has("departments")
      ? db.department.findMany({
          where: { ...deptWhere, OR: [{ name: like }, { nameMy: like }, { code: like }] },
          select: { id: true, name: true, code: true, company: { select: { name: true } } },
          take: 5,
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    allowedSet.has("companies")
      ? db.company.findMany({
          where: { ...compWhere, OR: [{ name: like }, { nameMy: like }, { code: like }] },
          select: { id: true, name: true, code: true, parent: { select: { name: true } } },
          take: 4,
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    allowedSet.has("positions")
      ? db.position.findMany({
          where: {
            ...(Object.keys(deptWhere).length > 0 ? { department: deptWhere } : {}),
            OR: [{ title: like }, { titleMy: like }, { code: like }],
          },
          select: { id: true, title: true, code: true, department: { select: { name: true } } },
          take: 4,
          orderBy: { title: "asc" },
        })
      : Promise.resolve([]),
    allowedSet.has("documents")
      ? db.documentFile.findMany({
          where: {
            isDeleted: false,
            ...companyEntityScopeWhere(scope, { includeEmployeeRelation: true, includeDepartmentId: true }),
            OR: [{ title: like }, { category: like }],
          },
          select: { id: true, title: true, category: true },
          take: 5,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    allowedSet.has("assets")
      ? db.asset.findMany({
          where: {
            ...companyEntityScopeWhere(scope),
            OR: [{ name: like }, { assetTag: like }, { serialNo: like }, { category: like }],
          },
          select: { id: true, name: true, assetTag: true, category: true },
          take: 5,
          orderBy: { assetTag: "asc" },
        })
      : Promise.resolve([]),
    allowedSet.has("announcements")
      ? db.announcement.findMany({
          where: {
            isActive: true,
            ...companyEntityScopeWhere(scope),
            OR: [{ title: like }, { titleMy: like }, { content: like }],
          },
          select: { id: true, title: true, isPinned: true },
          take: 4,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    allowedSet.has("recruitment")
      ? db.jobOpening.findMany({
          where: {
            ...(Object.keys(deptWhere).length > 0 ? { department: deptWhere } : {}),
            OR: [{ title: like }, { description: like }],
          },
          select: { id: true, title: true, status: true },
          take: 4,
        })
      : Promise.resolve([]),
    allowedSet.has("training")
      ? db.training.findMany({
          where: {
            ...companyEntityScopeWhere(scope),
            OR: [{ title: like }, { titleMy: like }, { description: like }],
          },
          select: { id: true, title: true, status: true },
          take: 4,
        })
      : Promise.resolve([]),
    allowedSet.has("payroll")
      ? db.payrollPeriod.findMany({
          where: {
            ...companyEntityScopeWhere(scope),
            name: like,
          },
          select: { id: true, name: true, status: true },
          take: 4,
        })
      : Promise.resolve([]),
    allowedSet.has("shifts")
      ? db.shift.findMany({
          where: {
            ...companyEntityScopeWhere(scope),
            OR: [{ name: like }, { nameMy: like }],
          },
          select: { id: true, name: true, startTime: true, endTime: true },
          take: 4,
        })
      : Promise.resolve([]),
  ]);

  const results: GlobalSearchHit[] = [
    ...employees.map((e) => ({
      type: "employee" as const,
      id: e.id,
      title: `${e.firstName} ${e.lastName}`.trim(),
      subtitle: [e.employeeNo, e.position?.title, e.department?.name].filter(Boolean).join(" · ") || null,
      href: `/dashboard/employees/${e.id}`,
      module: "employees" as ModuleKey,
    })),
    ...departments.map((d) => ({
      type: "department" as const,
      id: d.id,
      title: d.name,
      subtitle: [d.code, d.company?.name].filter(Boolean).join(" · ") || null,
      href: "/dashboard/departments",
      module: "departments" as ModuleKey,
    })),
    ...companies.map((c) => ({
      type: "company" as const,
      id: c.id,
      title: c.name,
      subtitle: [c.code, c.parent?.name].filter(Boolean).join(" · ") || null,
      href: "/dashboard/companies",
      module: "companies" as ModuleKey,
    })),
    ...positions.map((p) => ({
      type: "position" as const,
      id: p.id,
      title: p.title,
      subtitle: [p.code, p.department?.name].filter(Boolean).join(" · ") || null,
      href: "/dashboard/positions",
      module: "positions" as ModuleKey,
    })),
    ...documents.map((doc) => ({
      type: "document" as const,
      id: doc.id,
      title: doc.title,
      subtitle: doc.category,
      href: "/dashboard/documents",
      module: "documents" as ModuleKey,
    })),
    ...assets.map((a) => ({
      type: "asset" as const,
      id: a.id,
      title: a.name,
      subtitle: [a.assetTag, a.category].filter(Boolean).join(" · "),
      href: "/dashboard/assets",
      module: "assets" as ModuleKey,
    })),
    ...announcements.map((a) => ({
      type: "announcement" as const,
      id: a.id,
      title: a.title,
      subtitle: a.isPinned ? "Pinned Announcement" : "Announcement",
      href: "/dashboard/announcements",
      module: "announcements" as ModuleKey,
    })),
    ...jobOpenings.map((j) => ({
      type: "job_opening" as const,
      id: j.id,
      title: j.title,
      subtitle: j.status,
      href: "/dashboard/recruitment",
      module: "recruitment" as ModuleKey,
    })),
    ...trainings.map((tr) => ({
      type: "training" as const,
      id: tr.id,
      title: tr.title,
      subtitle: tr.status,
      href: "/dashboard/training",
      module: "training" as ModuleKey,
    })),
    ...payrollPeriods.map((pp) => ({
      type: "payroll_period" as const,
      id: pp.id,
      title: `Payroll ${pp.name}`,
      subtitle: pp.status,
      href: "/dashboard/payroll",
      module: "payroll" as ModuleKey,
    })),
    ...shifts.map((s) => ({
      type: "shift" as const,
      id: s.id,
      title: s.name,
      subtitle: `${s.startTime} – ${s.endTime}`,
      href: "/dashboard/shifts",
      module: "shifts" as ModuleKey,
    })),
  ];

  return NextResponse.json({ results, engine: "prisma" });
}
