"use client";

// Assets module — register assets, assign to employees, track returns and history.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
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
import { useT, T } from "@/lib/i18n";
import { MmText } from "@/components/shared/mm-text";
import { StatCard } from "@/components/features/dashboard/stat-card";
import { formatDate, formatDateTime, formatMoney } from "@/lib/constants";
import {
  Boxes,
  CircleDot,
  History,
  Laptop,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Wrench,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type AssetEmployee = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
};

type AssetAssignmentRow = {
  id: string;
  assignedAt: string;
  returnedAt: string | null;
  conditionOut: string | null;
  conditionIn: string | null;
  note: string | null;
  employee: AssetEmployee;
};

type AssetRow = {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  subCategory: string | null;
  serialNo: string | null;
  purchaseDate: string | null;
  purchasePrice: number | null;
  status: string;
  condition: string;
  note: string | null;
  assignments: AssetAssignmentRow[];
};

type LiteEmployee = { id: string; name: string; employeeNo: string };

type AssetForm = {
  assetTag: string;
  name: string;
  category: string;
  subCategory: string;
  serialNo: string;
  purchaseDate: string; // "" = none
  purchasePrice: string; // "" = none
  condition: string;
  note: string;
};

type DeleteTarget = { id: string; assetTag: string; name: string };

// ─── Constants & helpers ─────────────────────────────────────────────

const ALL = "__all__";

const ASSET_CATEGORIES = ["ELECTRONICS", "FURNITURE", "VEHICLE", "OTHER"] as const;
const ASSET_STATUSES = ["AVAILABLE", "ASSIGNED", "MAINTENANCE", "RETIRED"] as const;
const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR"] as const;

const EMPTY_FORM: AssetForm = {
  assetTag: "",
  name: "",
  category: "ELECTRONICS",
  subCategory: "CAR",
  serialNo: "",
  purchaseDate: "",
  purchasePrice: "",
  condition: "GOOD",
  note: "",
};

function activeAssignment(asset: AssetRow): AssetAssignmentRow | null {
  return asset.assignments.find((a) => !a.returnedAt) ?? asset.assignments[0] ?? null;
}

function statusVariant(status: string): "success" | "info" | "outline" {
  if (status === "AVAILABLE") return "success";
  if (status === "ASSIGNED") return "info";
  return "outline";
}

// ─── Small presentational helpers ────────────────────────────────────

function EmployeeName({ employee }: { employee: AssetEmployee }) {
  const { isMy, bi } = useT();
  const enName = `${employee.firstName} ${employee.lastName}`.trim();
  if (isMy && employee.fullNameMy) return <MmText>{employee.fullNameMy}</MmText>;
  return <>{bi(enName, null)}</>;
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

function EmptyState({ searchActive }: { searchActive: boolean }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Boxes className="h-6 w-6 text-muted-foreground" />
      </div>
      <p className="text-sm font-medium">{t("assets.empty")}</p>
      {searchActive && <p className="text-sm text-muted-foreground">{t("common.noResults")}</p>}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────

export function AssetsClient() {
  const { toast } = useToast();
  const { t, bi } = useT();

  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(ALL);

  // New / edit dialog
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AssetRow | null>(null);
  const [form, setForm] = useState<AssetForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Assign dialog
  const [assignAsset, setAssignAsset] = useState<AssetRow | null>(null);
  const [assignEmployeeId, setAssignEmployeeId] = useState("");
  const [assignCondition, setAssignCondition] = useState("GOOD");
  const [assignNote, setAssignNote] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);

  // Return dialog
  const [returnTarget, setReturnTarget] = useState<{ asset: AssetRow; assignment: AssetAssignmentRow } | null>(null);
  const [returnCondition, setReturnCondition] = useState("GOOD");
  const [returnNote, setReturnNote] = useState("");
  const [returning, setReturning] = useState(false);

  // History dialog
  const [historyAsset, setHistoryAsset] = useState<AssetRow | null>(null);
  const [historyAssignments, setHistoryAssignments] = useState<AssetAssignmentRow[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  function loadAssets() {
    return fetch("/api/assets")
      .then((r) => r.json())
      .then((data: { assets?: AssetRow[] }) => {
        if (Array.isArray(data.assets)) setAssets(data.assets);
      })
      .catch(() => {
        toast({ title: t("common.error"), variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadAssets();
  }, []);

  // ── New / edit ──
  function openFormDialog(asset?: AssetRow) {
    setEditing(asset ?? null);
    setForm(
      asset
        ? {
            assetTag: asset.assetTag,
            name: asset.name,
            category: asset.category,
            subCategory: asset.subCategory ?? "CAR",
            serialNo: asset.serialNo ?? "",
            purchaseDate: asset.purchaseDate ? asset.purchaseDate.slice(0, 10) : "",
            purchasePrice: asset.purchasePrice != null ? String(asset.purchasePrice) : "",
            condition: asset.condition,
            note: asset.note ?? "",
          }
        : { ...EMPTY_FORM }
    );
    setFormOpen(true);
  }

  function closeFormDialog() {
    setFormOpen(false);
    setEditing(null);
    setForm({ ...EMPTY_FORM });
  }

  async function submitForm() {
    if (!form.name.trim()) {
      toast({ title: t("common.name") + " — " + t("common.required"), variant: "destructive" });
      return;
    }
    const priceTrim = form.purchasePrice.trim();
    let price: number | null = null;
    if (priceTrim !== "") {
      const n = Number(priceTrim);
      if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
        toast({ title: t("assets.purchasePrice") + " — " + t("common.required"), variant: "destructive" });
        return;
      }
      price = n;
    }
    setSaving(true);
    try {
      const payload = {
        assetTag: form.assetTag.trim() || null,
        name: form.name.trim(),
        category: form.category,
        subCategory: form.category === "VEHICLE" ? (form.subCategory as "CAR" | "MOTORCYCLE") : null,
        serialNo: form.serialNo.trim() || null,
        purchaseDate: form.purchaseDate || null,
        purchasePrice: price,
        condition: form.condition,
        note: form.note.trim() || null,
      };
      const res = await fetch(editing ? `/api/assets/${editing.id}` : "/api/assets", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: editing ? t("common.updated") : t("common.created") });
      closeFormDialog();
      loadAssets();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  // ── Assign ──
  function openAssignDialog(asset: AssetRow) {
    setAssignAsset(asset);
    setAssignEmployeeId("");
    setAssignCondition(asset.condition);
    setAssignNote("");
    fetch("/api/employees-lite")
      .then((r) => r.json())
      .then((data: { employees?: LiteEmployee[] }) => {
        if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
      })
      .catch(() => {});
  }

  function closeAssignDialog() {
    setAssignAsset(null);
    setAssignEmployeeId("");
    setAssignNote("");
  }

  async function submitAssign() {
    if (!assignAsset) return;
    if (!assignEmployeeId) {
      toast({ title: t("common.selectEmployee"), variant: "destructive" });
      return;
    }
    setAssigning(true);
    try {
      const res = await fetch(`/api/assets/${assignAsset.id}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: assignEmployeeId,
          conditionOut: assignCondition,
          note: assignNote.trim() || null,
        }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("assets.assignSuccess"), description: assignAsset.assetTag });
      closeAssignDialog();
      loadAssets();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setAssigning(false);
    }
  }

  // ── Return ──
  function openReturnDialog(asset: AssetRow) {
    const active = activeAssignment(asset);
    if (!active) return;
    setReturnTarget({ asset, assignment: active });
    setReturnCondition(asset.condition);
    setReturnNote("");
  }

  function closeReturnDialog() {
    setReturnTarget(null);
    setReturnNote("");
  }

  async function submitReturn() {
    if (!returnTarget) return;
    setReturning(true);
    try {
      const res = await fetch(`/api/assets/assignments/${returnTarget.assignment.id}/return`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conditionIn: returnCondition,
          note: returnNote.trim() || null,
        }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("assets.returnSuccess"), description: returnTarget.asset.assetTag });
      closeReturnDialog();
      loadAssets();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setReturning(false);
    }
  }

  // ── History ──
  function openHistory(asset: AssetRow) {
    setHistoryAsset(asset);
    setHistoryAssignments([]);
    setHistoryLoading(true);
    fetch(`/api/assets/${asset.id}/assignments`)
      .then((r) => r.json())
      .then((data: { assignments?: AssetAssignmentRow[] }) => {
        if (Array.isArray(data.assignments)) setHistoryAssignments(data.assignments);
      })
      .catch(() => {})
      .finally(() => setHistoryLoading(false));
  }

  // ── Delete ──
  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/assets/${deleteTarget.id}`, { method: "DELETE" });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: `${deleteTarget.assetTag} ${deleteTarget.name}` });
      setDeleteTarget(null);
      loadAssets();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // ── Derived data ──
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (statusFilter !== ALL && a.status !== statusFilter) return false;
      if (!q) return true;
      const active = activeAssignment(a);
      const emp = active
        ? `${active.employee.firstName} ${active.employee.lastName} ${active.employee.employeeNo} ${active.employee.fullNameMy ?? ""}`
        : "";
      return `${a.name} ${a.assetTag} ${a.serialNo ?? ""} ${emp}`.toLowerCase().includes(q);
    });
  }, [assets, search, statusFilter]);

  const stats = useMemo(() => {
    let available = 0;
    let assigned = 0;
    let maintenance = 0;
    let totalValue = 0;
    for (const a of assets) {
      if (a.status === "AVAILABLE") available++;
      if (a.status === "ASSIGNED") assigned++;
      if (a.status === "MAINTENANCE") maintenance++;
      if (a.purchasePrice) totalValue += a.purchasePrice;
    }
    return { available, assigned, maintenance, totalValue };
  }, [assets]);

  const actionBtn =
    "h-9 w-9 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="assets.title" />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <T k="assets.subtitle" />
          </p>
        </div>
        <Button onClick={() => openFormDialog()} className="sm:ml-auto">
          <Plus className="mr-2 h-4 w-4" />
          <T k="assets.newAsset" />
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={PackageCheck} label={t("assets.statAvailable")} value={String(stats.available)} />
        <StatCard icon={CircleDot} label={t("assets.statAssigned")} value={String(stats.assigned)} />
        <StatCard icon={Wrench} label={t("assets.statMaintenance")} value={String(stats.maintenance)} />
        <StatCard icon={Laptop} label={t("assets.statValue")} value={formatMoney(stats.totalValue)} />
      </div>

      {/* Table */}
      <Card className="glass-card border-0">
        <CardContent className="px-4 sm:px-6">
          <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t("assets.searchPlaceholder")}
                aria-label={t("common.search")}
                className="pl-8"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-52" aria-label={t("common.status")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>
                  <T k="common.allStatuses" />
                </SelectItem>
                {ASSET_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="overflow-x-auto pb-4">
            <Table className="min-w-[920px]">
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <T k="assets.assetTag" />
                  </TableHead>
                  <TableHead>
                    <T k="common.name" />
                  </TableHead>
                  <TableHead>
                    <T k="common.category" />
                  </TableHead>
                  <TableHead>
                    <T k="assets.condition" />
                  </TableHead>
                  <TableHead>
                    <T k="common.status" />
                  </TableHead>
                  <TableHead>
                    <T k="common.assignedTo" />
                  </TableHead>
                  <TableHead className="text-right">
                    <T k="common.actions" />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableSkeletonRows cols={7} />
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7}>
                      <EmptyState searchActive={search.trim().length > 0 || statusFilter !== ALL} />
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((asset) => {
                    const active = activeAssignment(asset);
                    return (
                      <TableRow key={asset.id}>
                        <TableCell>
                          <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                            {asset.assetTag}
                          </code>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{asset.name}</div>
                          {asset.serialNo && (
                            <div className="text-xs text-muted-foreground">S/N {asset.serialNo}</div>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary">{t(`status.${asset.category}`)}</Badge>
                        </TableCell>
                        <TableCell>
                          <span className="text-sm">{t(`status.${asset.condition}`)}</span>
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(asset.status)}>
                            {t(`status.${asset.status}`)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {active ? (
                            <div>
                              <div className="text-sm">
                                <EmployeeName employee={active.employee} />
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {active.employee.employeeNo}
                              </div>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            {asset.status === "AVAILABLE" && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("assets.assign")} ${asset.assetTag}`}
                                title={t("assets.assign")}
                                onClick={() => openAssignDialog(asset)}
                              >
                                <UserPlus className="h-4 w-4" />
                              </Button>
                            )}
                            {asset.status === "ASSIGNED" && active && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className={actionBtn}
                                aria-label={`${t("assets.returnAsset")} ${asset.assetTag}`}
                                title={t("assets.returnAsset")}
                                onClick={() => openReturnDialog(asset)}
                              >
                                <RotateCcw className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="icon"
                              className={actionBtn}
                              aria-label={`${t("assets.history")} ${asset.assetTag}`}
                              title={t("assets.history")}
                              onClick={() => openHistory(asset)}
                            >
                              <History className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={actionBtn}
                              aria-label={`${t("common.edit")} ${asset.assetTag}`}
                              title={t("common.edit")}
                              onClick={() => openFormDialog(asset)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={actionBtn}
                              aria-label={`${t("common.delete")} ${asset.assetTag}`}
                              title={active ? t("assets.activeAssignment") : t("common.delete")}
                              disabled={active !== null}
                              onClick={() =>
                                setDeleteTarget({
                                  id: asset.id,
                                  assetTag: asset.assetTag,
                                  name: asset.name,
                                })
                              }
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
        </CardContent>
      </Card>

      {/* New / Edit dialog */}
      <Dialog open={formOpen} onOpenChange={(open) => (open ? setFormOpen(true) : closeFormDialog())}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? <T k="assets.editAsset" /> : <T k="assets.newAsset" />}</DialogTitle>
            <DialogDescription>
              {editing ? editing.assetTag : <T k="assets.subtitle" />}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="asset-tag">
                <T k="assets.assetTag" />
              </Label>
              <Input
                id="asset-tag"
                value={form.assetTag}
                onChange={(e) => setForm((f) => ({ ...f, assetTag: e.target.value }))}
                placeholder="AST-0001"
                disabled={saving}
              />
              <p className="text-xs text-muted-foreground">
                <T k="assets.tagHint" />
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-name">
                <T k="common.name" /> *
              </Label>
              <Input
                id="asset-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="MacBook Pro 14"
                disabled={saving}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>
                  <T k="common.category" />
                </Label>
                <Select
                  value={form.category}
                  onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}
                  disabled={saving}
                >
                  <SelectTrigger aria-label={t("common.category")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSET_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`status.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {form.category === "VEHICLE" && (
                <div className="space-y-1.5">
                  <Label>
                    <T k="assetRequests.vehicleType" />
                  </Label>
                  <Select
                    value={form.subCategory}
                    onValueChange={(v) => setForm((f) => ({ ...f, subCategory: v }))}
                    disabled={saving}
                  >
                    <SelectTrigger aria-label={t("assetRequests.vehicleType")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CAR">{t("assetRequests.car")}</SelectItem>
                      <SelectItem value="MOTORCYCLE">{t("assetRequests.motorcycle")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>
                  <T k="assets.condition" />
                </Label>
                <Select
                  value={form.condition}
                  onValueChange={(v) => setForm((f) => ({ ...f, condition: v }))}
                  disabled={saving}
                >
                  <SelectTrigger aria-label={t("assets.condition")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSET_CONDITIONS.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(`status.${c}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-serial">
                <T k="assets.serialNo" />
              </Label>
              <Input
                id="asset-serial"
                value={form.serialNo}
                onChange={(e) => setForm((f) => ({ ...f, serialNo: e.target.value }))}
                disabled={saving}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="asset-purchase-date">
                  <T k="assets.purchaseDate" />
                </Label>
                <Input
                  id="asset-purchase-date"
                  type="date"
                  value={form.purchaseDate}
                  onChange={(e) => setForm((f) => ({ ...f, purchaseDate: e.target.value }))}
                  disabled={saving}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="asset-price">
                  <T k="assets.purchasePrice" />
                </Label>
                <Input
                  id="asset-price"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.purchasePrice}
                  onChange={(e) => setForm((f) => ({ ...f, purchasePrice: e.target.value }))}
                  disabled={saving}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-note">
                <T k="common.note" />
              </Label>
              <Textarea
                id="asset-note"
                rows={2}
                value={form.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                disabled={saving}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeFormDialog} disabled={saving}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={submitForm} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {editing ? <T k="common.saveChanges" /> : <T k="common.create" />}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign dialog */}
      <Dialog
        open={assignAsset !== null}
        onOpenChange={(open) => (open ? undefined : closeAssignDialog())}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <T k="assets.assignAsset" />
            </DialogTitle>
            <DialogDescription>
              {assignAsset?.assetTag} · {assignAsset?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>
                <T k="common.employee" /> *
              </Label>
              <Select value={assignEmployeeId} onValueChange={setAssignEmployeeId} disabled={assigning}>
                <SelectTrigger aria-label={t("common.selectEmployee")}>
                  <SelectValue placeholder={t("common.selectEmployee")} />
                </SelectTrigger>
                <SelectContent>
                  {liteEmployees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.employeeNo} · {e.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>
                <T k="assets.conditionOut" />
              </Label>
              <Select value={assignCondition} onValueChange={setAssignCondition} disabled={assigning}>
                <SelectTrigger aria-label={t("assets.conditionOut")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSET_CONDITIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`status.${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-note">
                <T k="common.note" />
              </Label>
              <Textarea
                id="assign-note"
                rows={2}
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                disabled={assigning}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeAssignDialog} disabled={assigning}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={submitAssign} disabled={assigning}>
              {assigning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
              <T k="assets.assign" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Return dialog */}
      <Dialog
        open={returnTarget !== null}
        onOpenChange={(open) => (open ? undefined : closeReturnDialog())}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <T k="assets.returnAsset" />
            </DialogTitle>
            <DialogDescription>
              {returnTarget?.asset.assetTag} · {returnTarget?.asset.name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>
                <T k="assets.conditionIn" />
              </Label>
              <Select value={returnCondition} onValueChange={setReturnCondition} disabled={returning}>
                <SelectTrigger aria-label={t("assets.conditionIn")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSET_CONDITIONS.map((c) => (
                    <SelectItem key={c} value={c}>
                      {t(`status.${c}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="return-note">
                <T k="common.note" />
              </Label>
              <Textarea
                id="return-note"
                rows={2}
                value={returnNote}
                onChange={(e) => setReturnNote(e.target.value)}
                disabled={returning}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeReturnDialog} disabled={returning}>
              <T k="common.cancel" />
            </Button>
            <Button onClick={submitReturn} disabled={returning}>
              {returning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
              <T k="assets.returnAsset" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* History dialog */}
      <Dialog
        open={historyAsset !== null}
        onOpenChange={(open) => (open ? undefined : setHistoryAsset(null))}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              <T k="assets.history" />
            </DialogTitle>
            <DialogDescription>
              {historyAsset?.assetTag} · {historyAsset?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-96 space-y-1 overflow-y-auto">
            {historyLoading ? (
              <div className="space-y-2 py-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : historyAssignments.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                <T k="assets.noHistory" />
              </p>
            ) : (
              historyAssignments.map((a) => (
                <div
                  key={a.id}
                  className="flex flex-col gap-1 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="text-sm font-medium">
                      <EmployeeName employee={a.employee} />
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        {a.employee.employeeNo}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {t("assets.assignedAt")}: {formatDateTime(a.assignedAt)}
                      {" · "}
                      {t("assets.returnedAt")}: {a.returnedAt ? formatDateTime(a.returnedAt) : "—"}
                    </div>
                    {(a.conditionOut || a.conditionIn || a.note) && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {a.conditionOut ? `${t("assets.conditionOut")}: ${t(`status.${a.conditionOut}`)}` : ""}
                        {a.conditionOut && a.conditionIn ? " · " : ""}
                        {a.conditionIn ? `${t("assets.conditionIn")}: ${t(`status.${a.conditionIn}`)}` : ""}
                        {a.note ? ` · ${a.note}` : ""}
                      </div>
                    )}
                  </div>
                  {a.returnedAt ? (
                    <Badge variant="outline" className="text-muted-foreground sm:ml-3">
                      {formatDate(a.returnedAt)}
                    </Badge>
                  ) : (
                    <Badge className="sm:ml-3">{t("status.ASSIGNED")}</Badge>
                  )}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteTarget(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="common.deleteConfirmTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget ? `${deleteTarget.assetTag} — ${deleteTarget.name}` : ""}{" "}
              <T k="common.deleteConfirmDesc" />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
