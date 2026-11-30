"use client";

// Organization chart & tree — company/department hierarchy visualization.
// Views (superadmin): "all" (whole group: companies + departments),
// "company" (companies only), "department" (one selected company with its
// departments). Everyone else sees only their own company's structure.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minus,
  Network,
  Plus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { T, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────

export type CompanyRow = {
  id: string;
  name: string;
  nameMy: string | null;
  code: string;
  description: string | null;
  isActive: boolean;
  parentId: string | null;
  parent: { id: string; name: string; code: string } | null;
  _count: { departments: number; children: number };
};

export type DepartmentRow = {
  id: string;
  name: string;
  nameMy: string | null;
  code: string;
  description: string | null;
  isActive: boolean;
  headId: string | null;
  parentId: string | null;
  companyId: string | null;
  head: {
    id: string;
    firstName: string;
    lastName: string;
    fullNameMy: string | null;
    employeeNo: string;
  } | null;
  parent: { id: string; name: string } | null;
  company: { id: string; name: string; code: string } | null;
  _count: { employees: number; positions: number };
};

export type ChartMode = "all" | "company" | "department";

export type ChartNode =
  | {
      kind: "company";
      id: string;
      company: CompanyRow;
      employeeCount: number;
      children: ChartNode[];
    }
  | {
      kind: "department";
      id: string;
      dept: DepartmentRow;
      employeeCount: number;
      children: ChartNode[];
    };

// ─── Tree building ───────────────────────────────────────────────────

function sortByName<T extends { name: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

function childrenOfDeptMap(departments: DepartmentRow[]): Map<string, DepartmentRow[]> {
  const map = new Map<string, DepartmentRow[]>();
  for (const d of departments) {
    if (d.parentId) {
      const arr = map.get(d.parentId) ?? [];
      arr.push(d);
      map.set(d.parentId, arr);
    }
  }
  return map;
}

function buildDeptNode(d: DepartmentRow, childrenMap: Map<string, DepartmentRow[]>): ChartNode {
  const children = sortByName(childrenMap.get(d.id) ?? []).map((child) =>
    buildDeptNode(child, childrenMap)
  );
  return {
    kind: "department",
    id: `d-${d.id}`,
    dept: d,
    employeeCount: d._count.employees,
    children,
  };
}

function employeeCountByCompany(departments: DepartmentRow[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const d of departments) {
    if (d.companyId) {
      map.set(d.companyId, (map.get(d.companyId) ?? 0) + d._count.employees);
    }
  }
  return map;
}

function childrenOfCompanyMap(companies: CompanyRow[]): Map<string, CompanyRow[]> {
  const map = new Map<string, CompanyRow[]>();
  for (const c of companies) {
    if (c.parentId) {
      const arr = map.get(c.parentId) ?? [];
      arr.push(c);
      map.set(c.parentId, arr);
    }
  }
  return map;
}

/**
 * Build chart nodes for a view mode.
 * - "department" requires a selected company id → single company root with
 *   its own department tree (clean, non-mixed structure).
 */
export function buildChartNodes(
  mode: ChartMode,
  companies: CompanyRow[],
  departments: DepartmentRow[],
  selectedCompanyId?: string | null
): ChartNode[] {
  const deptChildren = childrenOfDeptMap(departments);
  const companyChildren = childrenOfCompanyMap(companies);
  const employeesByCompany = employeeCountByCompany(departments);

  if (mode === "department") {
    if (!selectedCompanyId) return [];
    const company = companies.find((c) => c.id === selectedCompanyId);
    if (!company) return [];
    const directDepts = sortByName(
      departments.filter((d) => d.companyId === company.id && !d.parentId)
    ).map((d) => buildDeptNode(d, deptChildren));
    return [
      {
        kind: "company",
        id: `c-${company.id}`,
        company,
        employeeCount: employeesByCompany.get(company.id) ?? 0,
        children: directDepts,
      },
    ];
  }

  if (mode === "company") {
    const buildCompany = (c: CompanyRow): ChartNode => ({
      kind: "company",
      id: `c-${c.id}`,
      company: c,
      employeeCount: employeesByCompany.get(c.id) ?? 0,
      children: sortByName(companyChildren.get(c.id) ?? []).map(buildCompany),
    });
    return sortByName(companies.filter((c) => !c.parentId)).map(buildCompany);
  }

  // mode === "all": company branches carry their departments; a department
  // hangs under its parent department when one exists, otherwise directly
  // under its company; departments with neither become standalone roots.
  const buildCompanyAll = (c: CompanyRow): ChartNode => {
    const companyBranches = sortByName(companyChildren.get(c.id) ?? []).map(buildCompanyAll);
    const directDepts = sortByName(
      departments.filter((d) => d.companyId === c.id && !d.parentId)
    ).map((d) => buildDeptNode(d, deptChildren));
    return {
      kind: "company",
      id: `c-${c.id}`,
      company: c,
      employeeCount: employeesByCompany.get(c.id) ?? 0,
      children: [...companyBranches, ...directDepts],
    };
  };

  const orphanDepts = sortByName(
    departments.filter((d) => !d.parentId && !d.companyId)
  ).map((d) => buildDeptNode(d, deptChildren));

  return [
    ...sortByName(companies.filter((c) => !c.parentId)).map(buildCompanyAll),
    ...orphanDepts,
  ];
}

// ─── Chart node card ─────────────────────────────────────────────────

type OrgCardProps = {
  node: ChartNode;
  isRoot: boolean;
  bi: (en?: string | null, my?: string | null) => string;
};

function OrgCard({ node, isRoot, bi }: OrgCardProps) {
  const isCompany = node.kind === "company";
  const name = isCompany
    ? bi(node.company.name, node.company.nameMy)
    : bi(node.dept.name, node.dept.nameMy);
  const code = isCompany ? node.company.code : node.dept.code;

  return (
    <div className={cn("org-card", isRoot && "org-card-root")}>
      <div className="org-card-name">
        {isCompany ? (
          <Building2 className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Network className="h-3.5 w-3.5" aria-hidden />
        )}
        <span title={name}>{name}</span>
      </div>
      <div className="org-card-meta">
        <span className="org-code">{code}</span>
        <span className="org-count" aria-label={`${node.employeeCount} employees`}>
          <Users className="h-3 w-3" aria-hidden />
          {node.employeeCount}
        </span>
      </div>
    </div>
  );
}

// ─── Recursive chart renderer (arbitrary depth) ─────────────────────

function DeepBranches({ nodes, bi }: { nodes: ChartNode[]; bi: OrgCardProps["bi"] }) {
  return (
    <ul className="org-tree-branch">
      {nodes.map((node) => (
        <li key={node.id}>
          <OrgCard node={node} isRoot={false} bi={bi} />
          {node.children.length > 0 && <DeepBranches nodes={node.children} bi={bi} />}
        </li>
      ))}
    </ul>
  );
}

function ChartTree({ nodes, bi }: { nodes: ChartNode[]; bi: OrgCardProps["bi"] }) {
  return (
    <div className="org-tree">
      <ul className="org-tree-list">
        {nodes.map((node) => (
          <li key={node.id}>
            <OrgCard node={node} isRoot bi={bi} />
            {node.children.length > 0 && (
              <ul className="org-tree-branch">
                {node.children.map((child) => (
                  <li key={child.id}>
                    <OrgCard node={child} isRoot={false} bi={bi} />
                    {child.children.length > 0 && (
                      <DeepBranches nodes={child.children} bi={bi} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Zoom controls ───────────────────────────────────────────────────

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.15;

// ─── Shared company picker (departments view) ────────────────────────

export function ChartCompanySelect({
  companies,
  value,
  onChange,
}: {
  companies: CompanyRow[];
  value: string | null;
  onChange: (companyId: string) => void;
}) {
  const { t, bi } = useT();
  const safeValue = value && companies.some((c) => c.id === value) ? value : companies[0]?.id ?? "";

  return (
    <Select
      value={safeValue}
      onValueChange={(v) => {
        if (v) onChange(v);
      }}
    >
      <SelectTrigger aria-label={t("departments.selectCompany")} className="h-9 w-full gap-2 sm:w-64">
        <Building2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <SelectValue placeholder={t("departments.selectCompany")} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {companies.map((c) => (
          <SelectItem key={c.id} value={c.id}>
            <span className="flex items-center gap-2">
              <span className="truncate">{bi(c.name, c.nameMy)}</span>
              <span className="org-code shrink-0">{c.code}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ─── OrgChartCard ────────────────────────────────────────────────────

export function OrgChartCard({
  mode,
  onModeChange,
  companies,
  departments,
  isSuperAdmin,
  chartCompanyId,
  onChartCompanyChange,
}: {
  mode: ChartMode;
  onModeChange: (mode: ChartMode) => void;
  companies: CompanyRow[];
  departments: DepartmentRow[];
  /** Non-superadmins are pinned to their own company (no mode tabs). */
  isSuperAdmin: boolean;
  /** Selected company for the "department" view. */
  chartCompanyId: string | null;
  onChartCompanyChange: (companyId: string) => void;
}) {
  const { t, bi } = useT();
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);

  const nodes = useMemo(
    () => buildChartNodes(mode, companies, departments, chartCompanyId),
    [mode, companies, departments, chartCompanyId]
  );

  const clampZoom = useCallback((z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)), []);

  // Escape closes the expanded overlay
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  const modeOptions: Array<{ value: ChartMode; label: string }> = [
    { value: "all", label: t("departments.viewAll") },
    { value: "company", label: t("departments.viewCompanies") },
    { value: "department", label: t("departments.viewDepartments") },
  ];

  const showModeTabs = isSuperAdmin;

  const controls = (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        aria-label={t("departments.zoomOut")}
        title={t("departments.zoomOut")}
        onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
      >
        <Minus className="h-4 w-4" />
      </Button>
      <button
        type="button"
        onClick={() => setZoom(1)}
        className="h-8 min-w-12 rounded-md border border-border bg-background px-2 text-xs font-medium tabular-nums text-muted-foreground hover:bg-accent hover:text-foreground"
        title={t("departments.zoomReset")}
      >
        {Math.round(zoom * 100)}%
      </button>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        aria-label={t("departments.zoomIn")}
        title={t("departments.zoomIn")}
        onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
      >
        <Plus className="h-4 w-4" />
      </Button>
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8"
        aria-label={t("departments.expand")}
        title={t("departments.expand")}
        onClick={() => setExpanded(true)}
      >
        <Maximize2 className="h-4 w-4" />
      </Button>
    </div>
  );

  const chart = (
    <div className="org-chart-scope overflow-x-auto overflow-y-hidden pb-2 pt-1">
      <div style={{ zoom }} className="min-w-fit">
        <ChartTree nodes={nodes} bi={bi} />
      </div>
    </div>
  );

  return (
    <section className="glass-card rounded-xl p-4 sm:p-5" aria-label={t("departments.orgChart")}>
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Network className="h-4.5 w-4.5" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-semibold leading-tight">
              <T k="departments.orgChart" />
            </h2>
            <p className="text-xs text-muted-foreground">
              {mode === "department" ? (
                <T k="departments.orgChartSubCompany" />
              ) : (
                <T k="departments.orgChartSub" />
              )}
            </p>
          </div>
        </div>
        <div className="shrink-0">{controls}</div>
      </div>

      {/* View switch + company select */}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        {showModeTabs && (
          <div
            role="tablist"
            aria-label={t("departments.viewLabel")}
            className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border bg-muted/50 p-1"
          >
            {modeOptions.map((opt) => (
              <button
                key={opt.value}
                role="tab"
                aria-selected={mode === opt.value}
                onClick={() => onModeChange(opt.value)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  mode === opt.value
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
        {mode === "department" && (
          <div className={cn("flex min-w-0 flex-1 items-center gap-2", showModeTabs && "sm:justify-end")}>
            <ChartCompanySelect
              companies={companies}
              value={chartCompanyId}
              onChange={onChartCompanyChange}
            />
          </div>
        )}
        {!showModeTabs && mode !== "department" ? null : null}
      </div>
      {!showModeTabs && (
        <p className="mt-2 text-xs text-muted-foreground">
          <T k="departments.ownCompanyOnly" />
        </p>
      )}

      {/* Chart */}
      {nodes.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-muted">
            <Network className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground">
            {mode === "department" && chartCompanyId ? (
              <T k="departments.noDepartmentsInCompany" />
            ) : (
              <T k="departments.emptyChart" />
            )}
          </p>
        </div>
      ) : (
        chart
      )}

      {/* Expanded overlay */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={t("departments.orgChart")}
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="text-sm font-semibold">
              <T k="departments.orgChart" />
            </h2>
            <div className="flex items-center gap-2">
              {controls}
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label={t("common.close")}
                onClick={() => setExpanded(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {mode === "department" && (
            <div className="border-b px-4 py-2">
              <ChartCompanySelect
                companies={companies}
                value={chartCompanyId}
                onChange={onChartCompanyChange}
              />
            </div>
          )}
          <div className="org-chart-scope flex-1 overflow-auto p-4">
            <div style={{ zoom }} className="min-w-fit">
              <ChartTree nodes={nodes} bi={bi} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ─── OrgTreeCard (expandable list) ───────────────────────────────────

export function OrgTreeCard({
  mode,
  companies,
  departments,
  canManage,
  isSuperAdmin,
  chartCompanyId,
  onChartCompanyChange,
  onEditDepartment,
}: {
  mode: ChartMode;
  companies: CompanyRow[];
  departments: DepartmentRow[];
  canManage: boolean;
  isSuperAdmin: boolean;
  chartCompanyId: string | null;
  onChartCompanyChange: (companyId: string) => void;
  onEditDepartment: (dept: DepartmentRow) => void;
}) {
  const { t, bi } = useT();
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const nodes = useMemo(
    () => buildChartNodes(mode, companies, departments, chartCompanyId),
    [mode, companies, departments, chartCompanyId]
  );

  const toggle = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  function TreeRows({ nodes: list, depth }: { nodes: ChartNode[]; depth: number }) {
    return (
      <>
        {list.map((node) => {
          const isCompany = node.kind === "company";
          const name = isCompany
            ? bi(node.company.name, node.company.nameMy)
            : bi(node.dept.name, node.dept.nameMy);
          const code = isCompany ? node.company.code : node.dept.code;
          const nodeActive = isCompany ? node.company.isActive : node.dept.isActive;
          const hasChildren = node.children.length > 0;
          const isOpen = expandedIds.has(node.id);

          return (
            <div key={node.id}>
              <div
                className={cn(
                  "group flex items-center gap-2 rounded-lg pr-2 transition-colors hover:bg-accent/60",
                  depth === 0 && "bg-muted/40"
                )}
                style={{ paddingLeft: depth * 22 + 8 }}
              >
                {hasChildren ? (
                  <button
                    type="button"
                    onClick={() => toggle(node.id)}
                    aria-expanded={isOpen}
                    aria-label={isOpen ? t("common.collapse") : t("common.expand")}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" aria-hidden />
                )}
                {isCompany ? (
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                ) : (
                  <Network className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span
                  className={cn(
                    "truncate text-sm",
                    depth === 0 ? "font-semibold" : "font-medium",
                    !nodeActive && "text-muted-foreground"
                  )}
                  title={name}
                >
                  {name}
                </span>
                <span className="org-code shrink-0">{code}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  ({node.children.length})
                </span>
                {canManage && !isCompany && (
                  <span className="ml-auto hidden shrink-0 sm:block">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => onEditDepartment(node.dept)}
                    >
                      {t("common.edit")}
                    </Button>
                  </span>
                )}
              </div>
              {hasChildren && isOpen && (
                <div className="ml-8 border-l pl-1">
                  <TreeRows nodes={node.children} depth={depth + 1} />
                </div>
              )}
            </div>
          );
        })}
      </>
    );
  }

  const countLabel =
    mode === "department"
      ? `${nodes[0]?.children.length ?? 0}`
      : `${nodes.length}`;

  return (
    <section className="glass-card rounded-xl p-4 sm:p-5" aria-label={t("departments.tree")}>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ChevronDown className="h-4.5 w-4.5" aria-hidden />
          </div>
          <h2 className="text-sm font-semibold leading-tight">
            <T k="departments.tree" />
          </h2>
        </div>
        {mode === "department" && isSuperAdmin && (
          <div className="sm:ml-auto">
            <ChartCompanySelect
              companies={companies}
              value={chartCompanyId}
              onChange={onChartCompanyChange}
            />
          </div>
        )}
        <span className={cn("text-xs text-muted-foreground", !(mode === "department" && isSuperAdmin) && "sm:ml-auto")}>
          {countLabel} ·{" "}
          {mode === "company"
            ? t("departments.viewCompanies")
            : mode === "department"
              ? t("departments.viewDepartments")
              : t("departments.viewAll")}
        </span>
      </div>

      {nodes.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {mode === "department" && chartCompanyId ? (
            <T k="departments.noDepartmentsInCompany" />
          ) : (
            <T k="departments.emptyChart" />
          )}
        </p>
      ) : (
        <div className="max-h-96 space-y-0.5 overflow-y-auto pr-1">
          <TreeRows nodes={nodes} depth={0} />
        </div>
      )}
    </section>
  );
}
