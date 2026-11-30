"use client";

// Positions — standalone page: job titles, seniority levels, department assignment.
import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Briefcase, Loader2, Pencil, Plus, Search, Trash2, Users } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type PositionRow = {
  id: string;
  title: string;
  titleMy: string | null;
  code: string;
  level: number;
  departmentId: string | null;
  isActive: boolean;
  department: { id: string; name: string } | null;
  _count: { employees: number };
};

type DepartmentLite = { id: string; name: string; nameMy: string | null };

type PosForm = {
  title: string;
  titleMy: string;
  code: string;
  level: string; // "1".."5"
  departmentId: string; // "__none__" sentinel or id
  isActive: boolean;
};

// ─── Constants ───────────────────────────────────────────────────────

const NONE = "__none__";

const EMPTY_POS_FORM: PosForm = {
  title: "",
  titleMy: "",
  code: "",
  level: "3",
  departmentId: NONE,
  isActive: true,
};

const LEVEL_LABELS: Record<number, string> = {
  1: "Junior",
  2: "Mid",
  3: "Senior",
  4: "Lead",
  5: "Director",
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

function LevelDots({ level }: { level: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-0.5" role="img" aria-label={`Seniority level ${level} of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            aria-hidden
            className={`h-1.5 w-1.5 rounded-full ${n <= level ? "bg-primary" : "bg-muted-foreground/25"}`}
          />
        ))}
      </span>
      <span className="text-xs text-muted-foreground">
        L{level} · {LEVEL_LABELS[level] ?? "—"}
      </span>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: ComponentType<{ className?: string }>;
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

// ─── Main component ──────────────────────────────────────────────────

export function PositionsClient({ canManage }: { canManage: boolean }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();

  const [positions, setPositions] = useState<PositionRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PositionRow | null>(null);
  const [form, setForm] = useState<PosForm>(EMPTY_POS_FORM);
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<PositionRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Initial load
  useEffect(() => {
    Promise.all([
      fetch("/api/positions").then((r) => r.json()),
      fetch("/api/departments").then((r) => r.json()),
    ])
      .then(([posData, deptData]: [{ positions?: PositionRow[] }, { departments?: DepartmentLite[] }]) => {
        if (Array.isArray(posData.positions)) setPositions(posData.positions);
        if (Array.isArray(deptData.departments)) {
          setDepartments(
            deptData.departments.map((d) => ({ id: d.id, name: d.name, nameMy: d.nameMy ?? null }))
          );
        }
      })
      .catch(() => {
        toast({ title: "Failed to load positions", variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }, [toast]);

  function reload() {
    fetch("/api/positions")
      .then((r) => r.json())
      .then((data: { positions?: PositionRow[] }) => {
        if (Array.isArray(data.positions)) setPositions(data.positions);
      })
      .catch(() => {});
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return positions;
    return positions.filter((p) =>
      `${p.title} ${p.titleMy ?? ""} ${p.code} ${p.department?.name ?? ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [positions, search]);

  // ── Dialog ──
  function openDialog(pos?: PositionRow) {
    setEditing(pos ?? null);
    setForm(
      pos
        ? {
            title: pos.title,
            titleMy: pos.titleMy ?? "",
            code: pos.code,
            level: String(pos.level),
            departmentId: pos.departmentId ?? NONE,
            isActive: pos.isActive,
          }
        : { ...EMPTY_POS_FORM }
    );
    setDialogOpen(true);
  }

  async function save() {
    if (form.title.trim().length < 2) {
      toast({
        title: "Invalid title",
        description: "Position title must be at least 2 characters.",
        variant: "destructive",
      });
      return;
    }
    if (!form.code.trim()) {
      toast({ title: "Code required", description: "Please enter a position code.", variant: "destructive" });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        titleMy: form.titleMy.trim() || null,
        code: form.code.trim().toUpperCase(),
        level: Number(form.level),
        departmentId: form.departmentId === NONE ? null : form.departmentId,
        isActive: form.isActive,
      };
      const res = await fetch(editing ? `/api/positions/${editing.id}` : "/api/positions", {
        method: editing ? "PUT" : "POST",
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
        title: editing ? t("common.updated") : t("common.created"),
        description: payload.title,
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
      const res = await fetch(`/api/positions/${deleteTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? "Please try again.", variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: `${deleteTarget.title} has been removed.` });
      setDeleteTarget(null);
      reload();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="nav.positions" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="positions.subtitle" />
          </p>
        </div>
        {canManage && (
          <Button onClick={() => openDialog()}>
            <Plus className="mr-2 h-4 w-4" />
            <T k="departments.addPosition" />
          </Button>
        )}
      </div>

      {/* Table card */}
      <div className="glass-card space-y-4 rounded-xl p-4 sm:p-6">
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

        <div className="max-h-[36rem] overflow-auto rounded-lg border">
          <Table className="min-w-[720px]">
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead><T k="departments.positionTitle" /></TableHead>
                <TableHead><T k="common.code" /></TableHead>
                <TableHead><T k="departments.level" /></TableHead>
                <TableHead><T k="common.department" /></TableHead>
                <TableHead className="text-center"><T k="departments.employees" /></TableHead>
                <TableHead><T k="common.status" /></TableHead>
                {canManage && <TableHead className="text-right"><T k="common.actions" /></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={canManage ? 7 : 6}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 7 : 6}>
                    <EmptyState
                      icon={Briefcase}
                      title={search ? t("common.noResults") : "No positions yet"}
                      hint={
                        search
                          ? "Try a different keyword or clear the search."
                          : canManage
                            ? "Create job positions and assign them to departments."
                            : "Positions will appear here once they are created."
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <div className="font-medium">{p.title}</div>
                      {p.titleMy && (
                        <div className="text-xs text-muted-foreground">
                          <MmText>{p.titleMy}</MmText>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{p.code}</code>
                    </TableCell>
                    <TableCell>
                      <LevelDots level={p.level} />
                    </TableCell>
                    <TableCell>
                      {p.department ? (
                        <span className="text-sm">{p.department.name}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary" className="gap-1">
                        <Users className="h-3 w-3" aria-hidden />
                        {p._count.employees}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={p.isActive} />
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.edit")} ${p.title}`}
                            title={t("common.edit")}
                            onClick={() => openDialog(p)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={actionBtn}
                            aria-label={`${t("common.delete")} ${p.title}`}
                            title={t("common.delete")}
                            onClick={() => setDeleteTarget(p)}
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

      {/* Create/edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? t("departments.editPosition") : t("departments.addPosition")}</DialogTitle>
            <DialogDescription asChild>
              <p className="text-muted-foreground">
                <T k="positions.subtitle" />
              </p>
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pos-title">{t("departments.positionTitle")} *</Label>
                <Input
                  id="pos-title"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Senior Developer"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pos-code">{t("common.code")} *</Label>
                <Input
                  id="pos-code"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                  placeholder="e.g. SDEV"
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="pos-title-my">{t("departments.titleMy")}</Label>
              <Input
                id="pos-title-my"
                value={form.titleMy}
                onChange={(e) => setForm((f) => ({ ...f, titleMy: e.target.value }))}
                placeholder="မြန်မာရာထူးအမည်"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pos-level">{t("departments.level")}</Label>
                <Select
                  value={form.level}
                  onValueChange={(v) => setForm((f) => ({ ...f, level: v }))}
                >
                  <SelectTrigger id="pos-level" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        L{n} — {LEVEL_LABELS[n]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pos-department">{t("common.department")}</Label>
                <Select
                  value={form.departmentId}
                  onValueChange={(v) => setForm((f) => ({ ...f, departmentId: v }))}
                >
                  <SelectTrigger id="pos-department" className="w-full">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    <SelectItem value={NONE}>{t("common.none")}</SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        <span className={isMy ? "mm-text" : ""}>{bi(d.name, d.nameMy)}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label htmlFor="pos-active" className="cursor-pointer">{t("common.active")}</Label>
              <Switch
                id="pos-active"
                checked={form.isActive}
                onCheckedChange={(v) => setForm((f) => ({ ...f, isActive: v }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {editing ? t("common.saveChanges") : t("departments.addPosition")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <span className="mb-1 block font-medium text-foreground">{deleteTarget?.title}</span>
              <T k="common.deleteConfirmDesc" />
              <span className="mt-2 block">Positions with assigned employees cannot be deleted.</span>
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
