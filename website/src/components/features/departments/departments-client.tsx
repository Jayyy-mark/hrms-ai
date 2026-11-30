"use client";

// Departments — organization module: per-company organization chart & tree,
// department list. Companies live on their own page (/dashboard/companies).

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { MmText } from "@/components/shared/mm-text";
import { T, useT } from "@/lib/i18n";
import {
  OrgChartCard,
  OrgTreeCard,
  type ChartMode,
  type CompanyRow,
  type DepartmentRow,
} from "./org-chart";
import { cn } from "@/lib/utils";
import { useShellStore, SCOPE_ALL } from "@/lib/shell-store";
import {
  Building2,
  Loader2,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type HeadInfo = {
  id: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  employeeNo: string;
};

// Reuse the API-shaped rows from the org chart module
type DeptRow = DepartmentRow & { head: HeadInfo | null };

type LiteEmployee = { id: string; name: string; employeeNo: string };

type DeptForm = {
  name: string;
  nameMy: string;
  code: string;
  description: string;
  companyId: string; // "__none__" sentinel or id
  parentId: string;
  headId: string;
  isActive: boolean;
};

type DeleteTarget = {
  id: string;
  name: string;
};

type ScopeInfo = { companyId: string | null; isGroupWide: boolean };

// ─── Constants ───────────────────────────────────────────────────────

const NONE = "__none__";

const EMPTY_DEPT_FORM: DeptForm = {
  name: "",
  nameMy: "",
  code: "",
  description: "",
  companyId: NONE,
  parentId: NONE,
  headId: NONE,
  isActive: true,
};

// ─── Small presentational helpers ────────────────────────────────────

function StatusBadge({ active }: { active: boolean }) {
  if (active) {
    return (
      <Badge>
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary-foreground/80" />
        <T k="common.active" />
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
      <T k="common.inactive" />
    </Badge>
  );
}

function TableSkeletonRows({ cols, rows = 5 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <TableRow key={i}>
          <TableCell colSpan={cols}>
            <Skeleton className="h-5 w-full" />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  hint: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Walks the tree and collects a node id + all its descendants (cycle guard). */
function collectSelfAndDescendants(rootId: string, list: Array<{ id: string; parentId: string | null }>): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const d of list) {
    if (d.parentId) {
      const arr = childrenByParent.get(d.parentId) ?? [];
      arr.push(d.id);
      childrenByParent.set(d.parentId, arr);
    }
  }
  const excluded = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length > 0) {
    const current = stack.pop() as string;
    for (const child of childrenByParent.get(current) ?? []) {
      if (!excluded.has(child)) {
        excluded.add(child);
        stack.push(child);
      }
    }
  }
  return excluded;
}

// ─── Main component ──────────────────────────────────────────────────

export function DepartmentsClient({
  canManage,
  isSuperAdmin,
  ownCompanyId,
}: {
  canManage: boolean;
  isSuperAdmin: boolean;
  ownCompanyId: string | null;
}) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();
  const selectedCompanyId = useShellStore((s) => s.selectedCompanyId);

  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [deptLoading, setDeptLoading] = useState(true);
  const [chartMode, setChartMode] = useState<ChartMode>(isSuperAdmin ? "department" : "department");
  const [explicitChartCompanyId, setExplicitChartCompanyId] = useState<string | null>(null);
  const [scopeInfo, setScopeInfo] = useState<ScopeInfo | null>(null);

  const [deptSearch, setDeptSearch] = useState("");

  // Department dialog
  const [deptDialogOpen, setDeptDialogOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<DeptRow | null>(null);
  const [deptForm, setDeptForm] = useState<DeptForm>(EMPTY_DEPT_FORM);
  const [deptSaving, setDeptSaving] = useState(false);
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);
  const [liteLoading, setLiteLoading] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Company query param for superadmins when a subsidiary is selected
  const scopeParam =
    isSuperAdmin && selectedCompanyId !== SCOPE_ALL ? selectedCompanyId : null;

  const loadLists = useCallback(
    (scopeQuery: string | null) => {
      const suffix = scopeQuery ? `?companyId=${encodeURIComponent(scopeQuery)}` : "";
      setDeptLoading(true);
      fetch(`/api/departments${suffix}`)
        .then((r) => r.json())
        .then((data: { departments?: DeptRow[]; scope?: ScopeInfo }) => {
          if (Array.isArray(data.departments)) setDepartments(data.departments);
          if (data.scope) setScopeInfo(data.scope);
        })
        .catch(() => {
          toast({ title: "Failed to load departments", variant: "destructive" });
        })
        .finally(() => setDeptLoading(false));

      fetch(`/api/companies${suffix}`)
        .then((r) => r.json())
        .then((data: { companies?: CompanyRow[]; scope?: ScopeInfo }) => {
          if (Array.isArray(data.companies)) setCompanies(data.companies);
        })
        .catch(() => {});
    },
    [toast]
  );

  // Initial load + reload when the company scope changes
  useEffect(() => {
    loadLists(scopeParam);
    setExplicitChartCompanyId(null);
  }, [selectedCompanyId]);

  function reloadLists() {
    loadLists(scopeParam);
  }

  // ── Chart company resolution ──
  // Scoped list: treat the scoped company as the tree root (its own parent
  // sits outside the scope). Prefer root companies with departments as default.
  const chartCompanies = useMemo(() => {
    const scopedId = scopeInfo?.companyId ?? null;
    if (!scopedId) return companies;
    return companies.map((c) => (c.id === scopedId ? { ...c, parentId: null } : c));
  }, [companies, scopeInfo]);

  const defaultChartCompanyId = useMemo<string | null>(() => {
    if (chartCompanies.length === 0) return null;
    if (!isSuperAdmin && scopeInfo?.companyId) return scopeInfo.companyId;
    const rootWithDepts = chartCompanies.find((c) => !c.parentId && c._count.departments > 0);
    const withDepts = chartCompanies.find((c) => c._count.departments > 0);
    return scopeInfo?.companyId ?? rootWithDepts?.id ?? withDepts?.id ?? chartCompanies[0]?.id ?? null;
  }, [chartCompanies, isSuperAdmin, scopeInfo]);

  const chartCompanyId = explicitChartCompanyId ?? defaultChartCompanyId;

  // ── Client-side search filtering ──
  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter((d) => {
      const head = d.head ? `${d.head.firstName} ${d.head.lastName}` : "";
      return `${d.name} ${d.nameMy ?? ""} ${d.code} ${head} ${d.parent?.name ?? ""} ${d.company?.name ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [departments, deptSearch]);

  // ── Department dialog ──
  function openDeptDialog(dept?: DeptRow) {
    const fallbackCompanyId =
      !isSuperAdmin && ownCompanyId
        ? ownCompanyId
        : chartCompanyId ?? NONE;
    setEditingDept(dept ?? null);
    setDeptForm(
      dept
        ? {
            name: dept.name,
            nameMy: dept.nameMy ?? "",
            code: dept.code,
            description: dept.description ?? "",
            companyId: dept.companyId ?? fallbackCompanyId,
            parentId: dept.parentId ?? NONE,
            headId: dept.headId ?? NONE,
            isActive: dept.isActive,
          }
        : {
            ...EMPTY_DEPT_FORM,
            companyId: fallbackCompanyId,
          }
    );
    setDeptDialogOpen(true);

    setLiteLoading(true);
    fetch("/api/employees-lite")
      .then((r) => r.json())
      .then((data: { employees?: LiteEmployee[] }) => {
        if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
      })
      .catch(() => {})
      .finally(() => setLiteLoading(false));
  }

  async function saveDept() {
    if (deptForm.name.trim().length < 2) {
      toast({
        title: "Invalid name",
        description: "Department name must be at least 2 characters.",
        variant: "destructive",
      });
      return;
    }
    if (!deptForm.code.trim()) {
      toast({ title: "Code required", description: "Please enter a department code.", variant: "destructive" });
      return;
    }

    setDeptSaving(true);
    try {
      const payload = {
        name: deptForm.name.trim(),
        nameMy: deptForm.nameMy.trim() || null,
        code: deptForm.code.trim().toUpperCase(),
        description: deptForm.description.trim() || null,
        companyId: deptForm.companyId === NONE ? null : deptForm.companyId,
        parentId: deptForm.parentId === NONE ? null : deptForm.parentId,
        headId: deptForm.headId === NONE ? null : deptForm.headId,
        isActive: deptForm.isActive,
      };
      const res = await fetch(editingDept ? `/api/departments/${editingDept.id}` : "/api/departments", {
        method: editingDept ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: t("common.error"),
          description: data.error ?? "Please try again.",
          variant: "destructive",
        });
        return;
      }
      toast({
        title: editingDept ? t("common.updated") : t("common.created"),
        description: payload.name,
      });
      setDeptDialogOpen(false);
      reloadLists();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeptSaving(false);
    }
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/departments/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: `${deleteTarget.name} has been removed.` });
      setDeleteTarget(null);
      reloadLists();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // Parent options exclude self + descendants (no cycles)
  const deptParentOptions = useMemo(() => {
    if (!editingDept) return departments;
    const excluded = collectSelfAndDescendants(editingDept.id, departments);
    return departments.filter((d) => !excluded.has(d.id));
  }, [departments, editingDept]);

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="departments.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="departments.subtitle" />
          </p>
        </div>
        {canManage && (
          <Button onClick={() => openDeptDialog()}>
            <Plus className="mr-2 h-4 w-4" />
            <T k="departments.add" />
          </Button>
        )}
      </div>

      {/* Organization chart */}
      <OrgChartCard
        mode={chartMode}
        onModeChange={setChartMode}
        companies={chartCompanies}
        departments={departments}
        isSuperAdmin={isSuperAdmin}
        chartCompanyId={chartCompanyId}
        onChartCompanyChange={setExplicitChartCompanyId}
      />

      {/* Organization tree */}
      <OrgTreeCard
        mode={chartMode}
        companies={chartCompanies}
        departments={departments}
        canManage={canManage}
        isSuperAdmin={isSuperAdmin}
        chartCompanyId={chartCompanyId}
        onChartCompanyChange={setExplicitChartCompanyId}
        onEditDepartment={openDeptDialog}
      />

      {/* Departments table */}
      <div className="glass-card space-y-4 rounded-xl p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={deptSearch}
              onChange={(e) => setDeptSearch(e.target.value)}
              placeholder={t("common.search")}
              aria-label={t("common.search")}
              className="pl-8"
            />
          </div>
          <span className="text-sm text-muted-foreground sm:ml-auto">
            {filteredDepartments.length} / {departments.length}
          </span>
        </div>

        <div className="max-h-[32rem] overflow-auto rounded-lg border">
          <Table className="min-w-[820px]">
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead><T k="common.name" /></TableHead>
                <TableHead><T k="common.code" /></TableHead>
                <TableHead><T k="departments.company" /></TableHead>
                <TableHead><T k="departments.head" /></TableHead>
                <TableHead className="text-center"><T k="departments.employees" /></TableHead>
                <TableHead><T k="common.status" /></TableHead>
                {canManage && <TableHead className="text-right"><T k="common.actions" /></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {deptLoading ? (
                <TableSkeletonRows cols={canManage ? 7 : 6} />
              ) : filteredDepartments.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 7 : 6}>
                    <EmptyState
                      icon={Network}
                      title={deptSearch ? t("common.noResults") : "No departments yet"}
                      hint={
                        deptSearch
                          ? "Try a different keyword or clear the search."
                          : canManage
                            ? "Create your first department to start building the organization tree."
                            : "Departments will appear here once they are created."
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                filteredDepartments.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <div className="font-medium">{d.name}</div>
                      {d.nameMy && (
                        <div className="text-xs text-muted-foreground">
                          <MmText>{d.nameMy}</MmText>
                        </div>
                      )}
                      {d.parent && (
                        <div className="mt-0.5 text-xs text-muted-foreground/80">
                          ↳ <T k="departments.under" /> {d.parent.name}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{d.code}</code>
                    </TableCell>
                    <TableCell>
                      {d.company ? (
                        <span className="text-sm">{bi(d.company.name)}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {d.head ? (
                        <div>
                          <div className="text-sm">
                            {bi(`${d.head.firstName} ${d.head.lastName}`, d.head.fullNameMy)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="gap-1">
                        <Users className="h-3 w-3" aria-hidden />
                        {d._count.employees}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={d.isActive} />
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.edit")} ${d.name}`}
                            title={t("common.edit")}
                            onClick={() => openDeptDialog(d)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.delete")} ${d.name}`}
                            title={t("common.delete")}
                            onClick={() => setDeleteTarget({ id: d.id, name: d.name })}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* ── Department create/edit dialog ── */}
      <Dialog open={deptDialogOpen} onOpenChange={setDeptDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingDept ? t("departments.edit") : t("departments.add")}</DialogTitle>
            <DialogDescription asChild>
              <p className="text-muted-foreground">
                {editingDept
                  ? "Update the department details below."
                  : "Create a department and assign it to a company."}
              </p>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="dept-name">{t("common.name")} *</Label>
                <Input
                  id="dept-name"
                  value={deptForm.name}
                  onChange={(e) => setDeptForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Engineering"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dept-code">{t("common.code")} *</Label>
                <Input
                  id="dept-code"
                  value={deptForm.code}
                  onChange={(e) => setDeptForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. ENG"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dept-name-my">{t("departments.nameMy")}</Label>
              <Input
                id="dept-name-my"
                value={deptForm.nameMy}
                onChange={(e) => setDeptForm((f) => ({ ...f, nameMy: e.target.value }))}
                placeholder="မြန်မာအမည်"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dept-description">{t("common.description")}</Label>
              <Textarea
                id="dept-description"
                value={deptForm.description}
                onChange={(e) => setDeptForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What does this department do?"
                rows={3}
              />
            </div>

            {isSuperAdmin ? (
              <div className="space-y-1.5">
                <Label htmlFor="dept-company">{t("departments.company")}</Label>
                <Select
                  value={deptForm.companyId}
                  onValueChange={(v) => setDeptForm((f) => ({ ...f, companyId: v }))}
                >
                  <SelectTrigger id="dept-company" className="w-full">
                    <SelectValue placeholder={t("common.none")} />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                    {companies.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        <span className={isMy ? "mm-text" : ""}>{bi(c.name, c.nameMy)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>{t("departments.company")}</Label>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/50 px-3 text-sm">
                  <Building2 className="h-4 w-4 text-primary" aria-hidden />
                  {deptForm.companyId !== NONE && companies.find((c) => c.id === deptForm.companyId)
                    ? bi(
                        companies.find((c) => c.id === deptForm.companyId)?.name,
                        companies.find((c) => c.id === deptForm.companyId)?.nameMy
                      )
                    : t("common.none")}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="dept-parent">{t("departments.parent")}</Label>
              <Select
                value={deptForm.parentId}
                onValueChange={(v) => setDeptForm((f) => ({ ...f, parentId: v }))}
              >
                <SelectTrigger id="dept-parent" className="w-full">
                  <SelectValue placeholder={t("common.none")} />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                  {deptParentOptions.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      <span className={isMy ? "mm-text" : ""}>{bi(d.name, d.nameMy)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dept-head">{t("departments.head")}</Label>
              <Select
                value={deptForm.headId}
                onValueChange={(v) => setDeptForm((f) => ({ ...f, headId: v }))}
              >
                <SelectTrigger id="dept-head" className="w-full">
                  <SelectValue placeholder={liteLoading ? t("common.loading") : "Unassigned"} />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                  {!liteLoading && liteEmployees.length === 0 && (
                    <SelectItem value="__empty__" disabled>No employees found</SelectItem>
                  )}
                  {liteEmployees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.name} ({e.employeeNo})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label htmlFor="dept-active" className="cursor-pointer">{t("common.active")}</Label>
              <Switch
                id="dept-active"
                checked={deptForm.isActive}
                onCheckedChange={(v) => setDeptForm((f) => ({ ...f, isActive: v }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeptDialogOpen(false)} disabled={deptSaving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={saveDept} disabled={deptSaving}>
              {deptSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editingDept ? t("common.saveChanges") : t("departments.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirmation ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className={cn("mb-1 block font-medium text-foreground", isMy && "mm-text")}>
                {deleteTarget?.name}
              </span>
              <T k="common.deleteConfirmDesc" />
              <span className="mt-2 block">
                Departments with assigned employees or child departments cannot be deleted.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault(); // keep the dialog open until the request settles
                confirmDelete();
              }}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
