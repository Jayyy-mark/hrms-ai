"use client";

// Roles & Permissions — superadmin-only page.
// Create custom roles, edit each role's per-module access matrix
// (no access / view / create / update / delete) and delete unused custom roles.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { T, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  MODULE_I18N_KEYS,
  MODULE_KEYS,
  emptyMatrix,
  fullMatrix,
  emptyModulePermissions,
  type ModuleKey,
  type ModulePermissions,
  type RoleMatrix,
} from "@/lib/permissions";
import { Loader2, Lock, Pencil, Plus, RotateCcw, ShieldCheck, Trash2, Users as UsersIcon } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type RoleRow = {
  id: string;
  key: string;
  name: string;
  nameMy: string | null;
  description: string | null;
  isSystem: boolean;
  locked: boolean;
  permissions: RoleMatrix;
  userCount: number;
};

type RoleFormState = {
  name: string;
  nameMy: string;
  description: string;
  copyFrom: string;
  permissions: RoleMatrix;
};

function countPermissions(m: RoleMatrix) {
  let full = 0;
  let view = 0;
  let create = 0;
  let update = 0;
  let del = 0;
  let none = 0;

  for (const key of MODULE_KEYS) {
    const p = m[key] || emptyModulePermissions();
    if (p.view && p.create && p.update && p.delete) {
      full += 1;
    }
    if (p.view) view += 1;
    if (p.create) create += 1;
    if (p.update) update += 1;
    if (p.delete) del += 1;
    if (!p.view && !p.create && !p.update && !p.delete) {
      none += 1;
    }
  }

  return { full, view, create, update, delete: del, none, total: MODULE_KEYS.length };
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

// ─── Permission matrix editor (shared by add & edit dialogs) ─────────

function PermissionMatrix({
  matrix,
  onChange,
  readOnly = false,
}: {
  matrix: RoleMatrix;
  onChange?: (key: ModuleKey, perms: ModulePermissions) => void;
  readOnly?: boolean;
}) {
  const { t } = useT();

  return (
    <div className="max-h-84 space-y-1.5 overflow-y-auto rounded-lg border p-2 bg-muted/10">
      {MODULE_KEYS.map((key) => {
        const perm = matrix[key] || emptyModulePermissions();
        const isNoAccess = !perm.view && !perm.create && !perm.update && !perm.delete;

        return (
          <div
            key={key}
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-md border border-border/40 bg-card/60 px-3 py-2 transition-colors hover:bg-accent/20"
          >
            <span className="min-w-0 truncate text-sm font-medium">{t(MODULE_I18N_KEYS[key])}</span>

            <div className="flex flex-wrap items-center gap-1 shrink-0">
              {/* No Access */}
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={isNoAccess}
                onClick={() => onChange?.(key, emptyModulePermissions())}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  readOnly && "cursor-default",
                  isNoAccess
                    ? "bg-destructive/15 text-destructive border border-destructive/30 font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {t("roles.levelNone")}
              </button>

              {/* View */}
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={perm.view}
                onClick={() => {
                  if (perm.view) {
                    onChange?.(key, emptyModulePermissions());
                  } else {
                    onChange?.(key, { ...perm, view: true });
                  }
                }}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  readOnly && "cursor-default",
                  perm.view
                    ? "bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40 font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {t("roles.levelView")}
              </button>

              {/* Create */}
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={perm.create}
                onClick={() => {
                  const next = !perm.create;
                  onChange?.(key, { ...perm, create: next, view: next ? true : perm.view });
                }}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  readOnly && "cursor-default",
                  perm.create
                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40 font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {t("roles.levelCreate")}
              </button>

              {/* Update */}
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={perm.update}
                onClick={() => {
                  const next = !perm.update;
                  onChange?.(key, { ...perm, update: next, view: next ? true : perm.view });
                }}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  readOnly && "cursor-default",
                  perm.update
                    ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40 font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {t("roles.levelUpdate")}
              </button>

              {/* Delete */}
              <button
                type="button"
                disabled={readOnly}
                aria-pressed={perm.delete}
                onClick={() => {
                  const next = !perm.delete;
                  onChange?.(key, { ...perm, delete: next, view: next ? true : perm.view });
                }}
                className={cn(
                  "rounded-md px-2 py-1 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  readOnly && "cursor-default",
                  perm.delete
                    ? "bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/40 font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                )}
              >
                {t("roles.levelDelete")}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function RolesClient() {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();
  const router = useRouter();

  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Create dialog
  const [creating, setCreating] = useState(false);
  const [createForm, setCreateForm] = useState<RoleFormState>({
    name: "",
    nameMy: "",
    description: "",
    copyFrom: "",
    permissions: emptyMatrix(),
  });
  const [creatingSave, setCreatingSave] = useState(false);

  // Edit dialog
  const [editing, setEditing] = useState<RoleRow | null>(null);
  const [editForm, setEditForm] = useState<RoleFormState>({
    name: "",
    nameMy: "",
    description: "",
    copyFrom: "",
    permissions: emptyMatrix(),
  });
  const [saving, setSaving] = useState(false);

  // Delete confirm
  const [deleting, setDeleting] = useState<RoleRow | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  async function load() {
    try {
      const res = await fetch("/api/roles");
      const data = (await res.json()) as { roles?: RoleRow[] };
      if (Array.isArray(data.roles)) setRoles(data.roles);
    } catch {
      toast({ title: "Failed to load roles", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter((r) =>
      `${r.name} ${r.nameMy ?? ""} ${r.key} ${r.description ?? ""}`.toLowerCase().includes(q)
    );
  }, [roles, search]);

  function openCreate() {
    setCreateForm({ name: "", nameMy: "", description: "", copyFrom: "", permissions: emptyMatrix() });
    setCreating(true);
  }

  function applyCopyFrom(key: string) {
    const source = roles.find((r) => r.key === key);
    setCreateForm((prev) => ({
      ...prev,
      copyFrom: key,
      permissions: source ? { ...source.permissions } : emptyMatrix(),
    }));
  }

  async function createRole() {
    if (!createForm.name.trim()) {
      toast({ title: t("roles.nameRequired"), variant: "destructive" });
      return;
    }
    setCreatingSave(true);
    try {
      const payload: Record<string, unknown> = {
        name: createForm.name.trim(),
        nameMy: createForm.nameMy.trim() || null,
        description: createForm.description.trim() || null,
        permissions: createForm.permissions,
      };
      if (createForm.copyFrom && createForm.copyFrom !== "blank") {
        payload.copyFrom = createForm.copyFrom;
      }
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { role?: RoleRow; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("roles.createdTitle"), description: data.role?.name });
      setCreating(false);
      if (data.role) setRoles((prev) => [...prev, data.role as RoleRow]);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setCreatingSave(false);
    }
  }

  function openEdit(role: RoleRow) {
    setEditing(role);
    setEditForm({
      name: role.name,
      nameMy: role.nameMy ?? "",
      description: role.description ?? "",
      copyFrom: "",
      permissions: { ...role.permissions },
    });
  }

  function setEditPerm(key: ModuleKey, perms: ModulePermissions) {
    setEditForm((prev) => ({ ...prev, permissions: { ...prev.permissions, [key]: perms } }));
  }

  function setAllEditPerms(mode: "full" | "view" | "none") {
    const perms =
      mode === "full"
        ? fullMatrix()
        : mode === "view"
          ? (Object.fromEntries(
              MODULE_KEYS.map((k) => [k, { view: true, create: false, update: false, delete: false }])
            ) as RoleMatrix)
          : emptyMatrix();
    setEditForm((prev) => ({ ...prev, permissions: perms }));
  }

  function resetPerms() {
    if (!editing) return;
    setEditForm((prev) => ({ ...prev, permissions: { ...editing.permissions } }));
  }

  function setAllCreatePerms(mode: "full" | "view" | "none") {
    const perms =
      mode === "full"
        ? fullMatrix()
        : mode === "view"
          ? (Object.fromEntries(
              MODULE_KEYS.map((k) => [k, { view: true, create: false, update: false, delete: false }])
            ) as RoleMatrix)
          : emptyMatrix();
    setCreateForm((prev) => ({ ...prev, permissions: perms }));
  }

  async function saveEdit() {
    if (!editing) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        permissions: editForm.permissions,
        description: editForm.description.trim() || null,
      };
      if (!editing.isSystem) {
        payload.name = editForm.name.trim();
        payload.nameMy = editForm.nameMy.trim() || null;
      }
      const res = await fetch(`/api/roles/${editing.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { role?: Partial<RoleRow>; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("roles.savedTitle"), description: bi(editing.name, editing.nameMy) });
      if (data.role) {
        setRoles((prev) =>
          prev.map((r) =>
            r.id === editing.id
              ? { ...r, ...data.role, permissions: data.role?.permissions ?? r.permissions }
              : r
          )
        );
      }
      setEditing(null);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      const res = await fetch(`/api/roles/${deleting.id}`, { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("roles.deletedTitle"), description: bi(deleting.name, deleting.nameMy) });
      setRoles((prev) => prev.filter((r) => r.id !== deleting.id));
      setDeleting(null);
      router.refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeletingBusy(false);
    }
  }

  const summary = useMemo(() => {
    let users = 0;
    for (const r of roles) {
      users += r.userCount;
    }
    return { roles: roles.length, custom: roles.filter((r) => !r.isSystem).length, users };
  }, [roles]);

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="roles.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="roles.subtitle" />
          </p>
        </div>
        <Button onClick={openCreate} className="gap-2 self-start sm:self-auto">
          <Plus className="h-4 w-4" aria-hidden />
          <T k="roles.add" />
        </Button>
      </div>

      {/* Roles table */}
      <div className="glass-card space-y-4 rounded-xl p-4 sm:p-6">
        <div className="relative w-full sm:max-w-xs">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>

        <div className="max-h-[36rem] overflow-auto rounded-lg border">
          <Table className="min-w-[760px]">
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead><T k="roles.colRole" /></TableHead>
                <TableHead className="w-[110px]"><T k="roles.colType" /></TableHead>
                <TableHead><T k="roles.colDescription" /></TableHead>
                <TableHead className="text-center"><T k="roles.colUsers" /></TableHead>
                <TableHead><T k="roles.colPermissions" /></TableHead>
                <TableHead className="text-right"><T k="common.actions" /></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableSkeletonRows cols={6} />
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    {search ? t("common.noResults") : t("roles.none")}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((r) => {
                  const counts = countPermissions(r.permissions);
                  const isAllFull = counts.full === counts.total;

                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
                          </div>
                          <div className="min-w-0">
                            <div className={cn("truncate font-medium", isMy && r.nameMy && "mm-text")}>
                              {bi(r.name, r.nameMy)}
                            </div>
                            <div className="truncate font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                              {r.key}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        {r.isSystem ? (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" aria-hidden />
                            <T k="roles.system" />
                          </Badge>
                        ) : (
                          <Badge className="bg-primary/10 text-primary">
                            <T k="roles.custom" />
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <p className={cn("max-w-56 truncate text-sm text-muted-foreground", isMy && r.nameMy && "mm-text")}>
                          {r.description ?? "—"}
                        </p>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="inline-flex items-center gap-1 text-sm">
                          <UsersIcon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                          {r.userCount}
                        </span>
                      </TableCell>
                      <TableCell>
                        {isAllFull ? (
                          <Badge variant="secondary" className="gap-1.5 bg-primary/10 text-primary border-primary/20 font-medium">
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden />
                            <span>{t("roles.allModulesFull")}</span>
                          </Badge>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            {counts.view > 0 && (
                              <Badge variant="secondary" className="gap-1 bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden />
                                {counts.view} {t("roles.viewShort")}
                              </Badge>
                            )}
                            {counts.create > 0 && (
                              <Badge variant="secondary" className="gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                                {counts.create} {t("roles.createShort")}
                              </Badge>
                            )}
                            {counts.update > 0 && (
                              <Badge variant="secondary" className="gap-1 bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
                                {counts.update} {t("roles.updateShort")}
                              </Badge>
                            )}
                            {counts.delete > 0 && (
                              <Badge variant="secondary" className="gap-1 bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20">
                                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />
                                {counts.delete} {t("roles.deleteShort")}
                              </Badge>
                            )}
                            {counts.none > 0 && (
                              <Badge variant="outline" className="gap-1 text-muted-foreground border-dashed">
                                <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" aria-hidden />
                                {counts.none} {t("roles.noneShort")}
                              </Badge>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("roles.editTitle")}: ${r.name}`}
                            title={t("roles.editTitle")}
                            onClick={() => openEdit(r)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(actionBtn, "hover:text-destructive focus-visible:text-destructive")}
                            aria-label={`${t("roles.deleteTitle")}: ${r.name}`}
                            title={r.isSystem ? t("roles.systemNoDelete") : t("roles.deleteTitle")}
                            disabled={r.isSystem || r.userCount > 0}
                            onClick={() => setDeleting(r)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        <p className="text-xs text-muted-foreground">
          {t("roles.summary")
            .replace("{roles}", String(summary.roles))
            .replace("{custom}", String(summary.custom))
            .replace("{users}", String(summary.users))}
        </p>
      </div>

      {/* ── Add role dialog ── */}
      <Dialog open={creating} onOpenChange={(open) => !open && setCreating(false)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle><T k="roles.addTitle" /></DialogTitle>
            <DialogDescription><T k="roles.addDesc" /></DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="role-name"><T k="roles.nameLabel" /></Label>
                <Input
                  id="role-name"
                  value={createForm.name}
                  onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder={t("roles.namePlaceholder")}
                  maxLength={50}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="role-name-my">
                  <T k="roles.nameMyLabel" />
                </Label>
                <Input
                  id="role-name-my"
                  value={createForm.nameMy}
                  onChange={(e) => setCreateForm((p) => ({ ...p, nameMy: e.target.value }))}
                  placeholder={t("roles.nameMyPlaceholder")}
                  maxLength={80}
                  className="mm-text"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="role-desc"><T k="roles.descLabel" /></Label>
              <Textarea
                id="role-desc"
                value={createForm.description}
                onChange={(e) => setCreateForm((p) => ({ ...p, description: e.target.value }))}
                placeholder={t("roles.descPlaceholder")}
                rows={2}
                maxLength={200}
              />
            </div>
            <div className="space-y-1.5">
              <Label><T k="roles.copyFromLabel" /></Label>
              <Select value={createForm.copyFrom} onValueChange={applyCopyFrom}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t("roles.copyFromPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="blank">{t("roles.copyFromBlank")}</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r.key} value={r.key}>
                      {bi(r.name, r.nameMy)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label><T k="roles.startMatrix" /></Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setAllCreatePerms("full")}
                  >
                    <T k="roles.allFull" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setAllCreatePerms("view")}
                  >
                    <T k="roles.allView" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={() => setAllCreatePerms("none")}
                  >
                    <T k="roles.allNone" />
                  </Button>
                </div>
              </div>
              <PermissionMatrix
                matrix={createForm.permissions}
                onChange={(key, perms) =>
                  setCreateForm((p) => ({ ...p, permissions: { ...p.permissions, [key]: perms } }))
                }
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)} disabled={creatingSave}>
              {t("common.cancel")}
            </Button>
            <Button onClick={createRole} disabled={creatingSave}>
              {creatingSave && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="roles.createAction" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit role dialog ── */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              <T k="roles.editTitle" />
              {editing ? (
                <span className={cn("ml-2 text-sm font-normal text-muted-foreground", isMy && editing.nameMy && "mm-text")}>
                  — {bi(editing.name, editing.nameMy)}
                </span>
              ) : null}
            </DialogTitle>
            <DialogDescription>
              {editing?.locked ? <T k="roles.lockedDesc" /> : <T k="roles.editDesc" />}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-1">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="edit-role-name"><T k="roles.nameLabel" /></Label>
                <Input
                  id="edit-role-name"
                  value={editing?.isSystem ? editing.name : editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  disabled={!!editing?.isSystem}
                  maxLength={50}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-role-name-my"><T k="roles.nameMyLabel" /></Label>
                <Input
                  id="edit-role-name-my"
                  value={editing?.isSystem ? (editing.nameMy ?? "") : editForm.nameMy}
                  onChange={(e) => setEditForm((p) => ({ ...p, nameMy: e.target.value }))}
                  disabled={!!editing?.isSystem}
                  maxLength={80}
                  className="mm-text"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-role-desc"><T k="roles.descLabel" /></Label>
              <Textarea
                id="edit-role-desc"
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                rows={2}
                maxLength={200}
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label><T k="roles.permissionLabel" /></Label>
                {!editing?.locked && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setAllEditPerms("full")}
                    >
                      <T k="roles.allFull" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setAllEditPerms("view")}
                    >
                      <T k="roles.allView" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setAllEditPerms("none")}
                    >
                      <T k="roles.allNone" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
                      onClick={resetPerms}
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden />
                      <T k="common.reset" />
                    </Button>
                  </div>
                )}
              </div>
              {editing?.locked && (
                <p className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                  <T k="roles.lockedNote" />
                </p>
              )}
              <PermissionMatrix
                matrix={editForm.permissions}
                onChange={setEditPerm}
                readOnly={!!editing?.locked}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={saveEdit} disabled={saving || !!editing?.locked}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {t("common.saveChanges")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete confirm ── */}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle><T k="roles.deleteTitle" /></AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? t("roles.deleteDesc").replace("{name}", bi(deleting.name, deleting.nameMy))
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingBusy}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
              disabled={deletingBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
