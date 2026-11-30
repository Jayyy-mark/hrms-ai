"use client";

// Companies — group structure page: holding company + subsidiaries,
// company-only organization tree and CRUD (create/edit/delete = superadmin).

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
import { OrgTreeCard, type CompanyRow } from "@/components/features/departments/org-chart";
import { useShellStore, SCOPE_ALL } from "@/lib/shell-store";
import { cn } from "@/lib/utils";
import {
  Building,
  Building2,
  Loader2,
  Network,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type CompanyForm = {
  name: string;
  nameMy: string;
  code: string;
  description: string;
  parentId: string; // "__none__" sentinel or id
  isActive: boolean;
};

type ScopeInfo = { companyId: string | null; isGroupWide: boolean };

const NONE = "__none__";

const EMPTY_COMPANY_FORM: CompanyForm = {
  name: "",
  nameMy: "",
  code: "",
  description: "",
  parentId: NONE,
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

function StatCard({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
}) {
  return (
    <div className="glass-card flex items-center gap-3 rounded-xl p-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-5 w-5" aria-hidden />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold leading-tight tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function TableSkeletonRows({ cols, rows = 4 }: { cols: number; rows?: number }) {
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
  for (const c of list) {
    if (c.parentId) {
      const arr = childrenByParent.get(c.parentId) ?? [];
      arr.push(c.id);
      childrenByParent.set(c.parentId, arr);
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

export function CompaniesClient({ isSuperAdmin }: { isSuperAdmin: boolean }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();
  const selectedCompanyId = useShellStore((s) => s.selectedCompanyId);

  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [scopeInfo, setScopeInfo] = useState<ScopeInfo | null>(null);

  // Company dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<CompanyRow | null>(null);
  const [form, setForm] = useState<CompanyForm>(EMPTY_COMPANY_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CompanyRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const scopeParam =
    isSuperAdmin && selectedCompanyId !== SCOPE_ALL ? selectedCompanyId : null;

  const loadCompanies = useCallback(
    (scopeQuery: string | null) => {
      const suffix = scopeQuery ? `?companyId=${encodeURIComponent(scopeQuery)}` : "";
      setLoading(true);
      fetch(`/api/companies${suffix}`)
        .then((r) => r.json())
        .then((data: { companies?: CompanyRow[]; scope?: ScopeInfo }) => {
          if (Array.isArray(data.companies)) setCompanies(data.companies);
          if (data.scope) setScopeInfo(data.scope);
        })
        .catch(() => {
          toast({ title: "Failed to load companies", variant: "destructive" });
        })
        .finally(() => setLoading(false));
    },
    [toast]
  );

  useEffect(() => {
    loadCompanies(scopeParam);
  }, [selectedCompanyId]);

  function reload() {
    loadCompanies(scopeParam);
  }

  // When scoped to one subsidiary, treat it as the root of the visible world
  // (its own parent sits outside the scope) so stats and the tree stay correct.
  const treeCompanies = useMemo(() => {
    const scopedId = scopeInfo?.companyId ?? null;
    if (!scopedId) return companies;
    return companies.map((c) => (c.id === scopedId ? { ...c, parentId: null } : c));
  }, [companies, scopeInfo]);

  // ── Stats ──
  const stats = useMemo(() => {
    const roots = treeCompanies.filter((c) => !c.parentId).length;
    const subs = treeCompanies.filter((c) => c.parentId).length;
    const depts = treeCompanies.reduce((sum, c) => sum + c._count.departments, 0);
    const active = treeCompanies.filter((c) => c.isActive).length;
    return { roots, subs, depts, active };
  }, [treeCompanies]);

  // ── Search ──
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      `${c.name} ${c.nameMy ?? ""} ${c.code} ${c.parent?.name ?? ""}`.toLowerCase().includes(q)
    );
  }, [companies, search]);

  // ── Dialog ──
  function openDialog(company?: CompanyRow) {
    setEditingCompany(company ?? null);
    setForm(
      company
        ? {
            name: company.name,
            nameMy: company.nameMy ?? "",
            code: company.code,
            description: company.description ?? "",
            parentId: company.parentId ?? NONE,
            isActive: company.isActive,
          }
        : { ...EMPTY_COMPANY_FORM }
    );
    setDialogOpen(true);
  }

  async function saveCompany() {
    if (form.name.trim().length < 2) {
      toast({
        title: "Invalid name",
        description: "Company name must be at least 2 characters.",
        variant: "destructive",
      });
      return;
    }
    if (!form.code.trim()) {
      toast({ title: "Code required", description: "Please enter a company code.", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        nameMy: form.nameMy.trim() || null,
        code: form.code.trim().toUpperCase(),
        description: form.description.trim() || null,
        parentId: form.parentId === NONE ? null : form.parentId,
        isActive: form.isActive,
      };
      const res = await fetch(editingCompany ? `/api/companies/${editingCompany.id}` : "/api/companies", {
        method: editingCompany ? "PUT" : "POST",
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
        title: editingCompany ? t("common.updated") : t("common.created"),
        description: payload.name,
      });
      setDialogOpen(false);
      reload();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/companies/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: `${deleteTarget.name} has been removed.` });
      setDeleteTarget(null);
      reload();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // Parent options exclude self + descendants (no cycles)
  const parentOptions = useMemo(() => {
    if (!editingCompany) return companies;
    const excluded = collectSelfAndDescendants(editingCompany.id, companies);
    return companies.filter((c) => !excluded.has(c.id));
  }, [companies, editingCompany]);

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="companies.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="companies.subtitle" />
          </p>
        </div>
        {isSuperAdmin && (
          <Button onClick={() => openDialog()}>
            <Plus className="mr-2 h-4 w-4" />
            <T k="companies.add" />
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={Building} label={t("companies.statTotal")} value={stats.roots + stats.subs} />
        <StatCard icon={Network} label={t("companies.statSubsidiaries")} value={stats.subs} />
        <StatCard icon={Building2} label={t("companies.statDepartments")} value={stats.depts} />
        <StatCard icon={Building} label={t("companies.statActive")} value={stats.active} />
      </div>

      {/* Company-only organization tree */}
      <OrgTreeCard
        mode="company"
        companies={treeCompanies}
        departments={[]}
        canManage={false}
        isSuperAdmin={false}
        chartCompanyId={null}
        onChartCompanyChange={() => {}}
        onEditDepartment={() => {}}
      />

      {/* Companies table */}
      <div className="glass-card space-y-4 rounded-xl p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("common.search")}
              aria-label={t("common.search")}
              className="pl-8"
            />
          </div>
          <span className="text-sm text-muted-foreground sm:ml-auto">
            {filtered.length} / {companies.length}
          </span>
        </div>

        <div className="max-h-[32rem] overflow-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead><T k="common.name" /></TableHead>
                <TableHead><T k="common.code" /></TableHead>
                <TableHead><T k="companies.parent" /></TableHead>
                <TableHead className="text-center"><T k="companies.departments" /></TableHead>
                <TableHead className="text-center"><T k="companies.children" /></TableHead>
                <TableHead><T k="common.status" /></TableHead>
                {isSuperAdmin && <TableHead className="text-right"><T k="common.actions" /></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeletonRows cols={isSuperAdmin ? 7 : 6} />
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isSuperAdmin ? 7 : 6}>
                    <EmptyState
                      icon={Building}
                      title={search ? t("common.noResults") : "No companies yet"}
                      hint={
                        search
                          ? "Try a different keyword or clear the search."
                          : isSuperAdmin
                            ? "Add the holding company and its subsidiaries to model your group."
                            : "Companies will appear here once they are created."
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <div className="flex items-center gap-1.5 font-medium">
                        {c.name}
                        {!c.parentId && (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                            <T k="companies.holding" />
                          </Badge>
                        )}
                      </div>
                      {c.nameMy && (
                        <div className="text-xs text-muted-foreground">
                          <MmText>{c.nameMy}</MmText>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{c.code}</code>
                    </TableCell>
                    <TableCell>
                      {c.parent ? (
                        <span className="text-sm">{bi(c.parent.name)}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center text-sm text-muted-foreground">
                      {c._count.departments}
                    </TableCell>
                    <TableCell className="text-center text-sm text-muted-foreground">
                      {c._count.children}
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={c.isActive} />
                    </TableCell>
                    {isSuperAdmin && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.edit")} ${c.name}`}
                            title={t("common.edit")}
                            onClick={() => openDialog(c)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.delete")} ${c.name}`}
                            title={t("common.delete")}
                            onClick={() => setDeleteTarget(c)}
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

      {/* ── Company create/edit dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingCompany ? t("companies.edit") : t("companies.add")}</DialogTitle>
            <DialogDescription asChild>
              <p className="text-muted-foreground">
                {editingCompany
                  ? "Update the company details below."
                  : "Add a holding company or a subsidiary to your group."}
              </p>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="company-name">{t("common.name")} *</Label>
                <Input
                  id="company-name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. MT Group Holding"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="company-code">{t("common.code")} *</Label>
                <Input
                  id="company-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. MTG"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="company-name-my">{t("companies.nameMy")}</Label>
              <Input
                id="company-name-my"
                value={form.nameMy}
                onChange={(e) => setForm((f) => ({ ...f, nameMy: e.target.value }))}
                placeholder="မြန်မာအမည်"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="company-description">{t("common.description")}</Label>
              <Textarea
                id="company-description"
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="What does this company do?"
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="company-parent">{t("companies.parent")}</Label>
              <Select
                value={form.parentId}
                onValueChange={(v) => setForm((f) => ({ ...f, parentId: v }))}
              >
                <SelectTrigger id="company-parent" className="w-full">
                  <SelectValue placeholder={t("companies.parentNone")} />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  <SelectItem value={NONE}>{t("companies.parentNone")}</SelectItem>
                  {parentOptions.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className={isMy ? "mm-text" : ""}>{bi(c.name, c.nameMy)}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label htmlFor="company-active" className="cursor-pointer">{t("common.active")}</Label>
              <Switch
                id="company-active"
                checked={form.isActive}
                onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={saveCompany} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editingCompany ? t("common.saveChanges") : t("companies.add")}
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
                <T k="companies.deleteHint" />
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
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
