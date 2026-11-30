"use client";

// Payroll module — periods, payslips, workflow (generate → adjust → approve → pay)
import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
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
import { useToast } from "@/hooks/use-toast";
import { useT, T } from "@/lib/i18n";
import { formatMoney, formatDate } from "@/lib/constants";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCheck,
  Clock,
  FileDown,
  FolderOpen,
  Info,
  Loader2,
  Pencil,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type PeriodRow = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  createdAt: string;
  payslipCount: number;
  netTotal: number;
};

type PeriodDetail = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
};

type PayrollEmployee = {
  id: string;
  employeeNo: string;
  firstName: string;
  lastName: string;
  fullNameMy: string | null;
  baseSalary: number;
  position: { title: string; titleMy: string | null } | null;
};

type PayrollRow = {
  id: string;
  employeeId: string;
  baseSalary: number;
  allowances: number;
  overtimePay: number;
  bonus: number;
  deductions: number;
  taxAmount: number;
  netPay: number;
  status: string;
  paidAt: string | null;
  note: string | null;
  employee: PayrollEmployee;
};

type PeriodForm = { name: string; startDate: string; endDate: string };

type RowForm = { allowances: number; bonus: number; deductions: number; note: string };

type ConfirmKind = "generate" | "approveAll" | "payAll";

// ─── Small presentational helpers ────────────────────────────────────

const STATUS_BADGE: Record<
  string,
  { variant: "outline" | "secondary" | "warning" | "info" | "success"; paid?: boolean }
> = {
  DRAFT: { variant: "outline" },
  PENDING: { variant: "warning" },
  PROCESSING: { variant: "info" },
  APPROVED: { variant: "success" },
  PAID: { variant: "success", paid: true },
};

function StatusBadge({ status }: { status: string }) {
  const { t } = useT();
  const cfg = STATUS_BADGE[status] ?? { variant: "outline" as const };
  return (
    <Badge variant={cfg.variant} className={cn("gap-1", cfg.paid && "font-medium")}>
      {cfg.paid && <Check className="h-3 w-3" aria-hidden />}
      {t(`status.${status}`)}
    </Badge>
  );
}

/** Bilingual DB text — picks the Myanmar field when active, with the mm-text treatment. */
function BiText({ en, my, className }: { en: string; my?: string | null; className?: string }) {
  const { bi, isMy } = useT();
  return (
    <span className={cn(isMy && my ? "mm-text" : "", className)}>{bi(en, my ?? null)}</span>
  );
}

function Money({ value, bold }: { value: number; bold?: boolean }) {
  return (
    <span className={cn("whitespace-nowrap tabular-nums", bold && "font-semibold")}>
      {formatMoney(value)}
    </span>
  );
}

function StatCard({
  icon: Icon,
  labelKey,
  value,
  loading,
}: {
  icon: ComponentType<{ className?: string }>;
  labelKey: string;
  value: string;
  loading: boolean;
}) {
  return (
    <div className="glass-card rounded-xl p-4">
      <div className="flex items-center gap-2 text-muted-foreground">
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        <T k={labelKey} className="text-xs font-medium leading-tight" />
      </div>
      <div className="mt-2 truncate text-xl font-semibold tabular-nums sm:text-2xl">
        {loading ? <Skeleton className="h-7 w-24" /> : value}
      </div>
    </div>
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
  textKey,
}: {
  icon: ComponentType<{ className?: string }>;
  textKey: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <p className="max-w-sm text-sm text-muted-foreground">
        <T k={textKey} />
      </p>
    </div>
  );
}

const CONFIRM_MAP: Record<ConfirmKind, { titleKey: string; descKey: string }> = {
  generate: { titleKey: "payroll.generateConfirmTitle", descKey: "payroll.generateConfirmDesc" },
  approveAll: { titleKey: "payroll.approvePeriodConfirmTitle", descKey: "payroll.approvePeriodConfirmDesc" },
  payAll: { titleKey: "payroll.payAllConfirmTitle", descKey: "payroll.payAllConfirmDesc" },
};

/** Clamp any typed value to a non-negative integer kyat amount. */
function toNonNegativeInt(raw: string): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 1_000_000_000);
}

const EMPTY_PERIOD_FORM: PeriodForm = { name: "", startDate: "", endDate: "" };

// ─── Main component ──────────────────────────────────────────────────

export function PayrollClient() {
  const { toast } = useToast();
  const { t } = useT();

  const [periods, setPeriods] = useState<PeriodRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [openPeriodId, setOpenPeriodId] = useState<string | null>(null);
  const [openPeriod, setOpenPeriod] = useState<PeriodDetail | null>(null);
  const [payslips, setPayslips] = useState<PayrollRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  // Create period dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<PeriodForm>(EMPTY_PERIOD_FORM);
  const [saving, setSaving] = useState(false);

  // Edit period dialog (DRAFT only)
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<PeriodForm>(EMPTY_PERIOD_FORM);
  const [editSaving, setEditSaving] = useState(false);

  // Edit payslip dialog (PENDING only)
  const [editRow, setEditRow] = useState<PayrollRow | null>(null);
  const [rowForm, setRowForm] = useState<RowForm>({ allowances: 0, bonus: 0, deductions: 0, note: "" });
  const [rowSaving, setRowSaving] = useState(false);

  // Confirmations + in-flight flags
  const [deleteTarget, setDeleteTarget] = useState<PeriodRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  // ── Data loading ──
  const loadPeriods = useCallback(async () => {
    try {
      const res = await fetch("/api/payroll/periods");
      const data: { periods?: PeriodRow[] } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), variant: "destructive" });
        return;
      }
      if (Array.isArray(data.periods)) setPeriods(data.periods);
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast, t]);

  const loadPeriodDetail = useCallback(
    async (id: string) => {
      setDetailLoading(true);
      try {
        const res = await fetch(`/api/payroll/periods/${id}`);
        const data: { period?: PeriodDetail; payrolls?: PayrollRow[]; error?: string } = await res
          .json()
          .catch(() => ({}));
        if (!res.ok) {
          toast({
            title: t("common.error"),
            description: data.error,
            variant: "destructive",
          });
          return;
        }
        if (data.period) {
          setOpenPeriod(data.period);
          setPayslips(Array.isArray(data.payrolls) ? data.payrolls : []);
        }
      } catch {
        toast({ title: t("common.error"), variant: "destructive" });
      } finally {
        setDetailLoading(false);
      }
    },
    [toast, t]
  );

  useEffect(() => {
    void loadPeriods();
  }, [loadPeriods]);

  // Refetch list + (when open) current period detail after any mutation
  const refresh = useCallback(async () => {
    void loadPeriods();
    if (openPeriodId) await loadPeriodDetail(openPeriodId);
  }, [loadPeriods, loadPeriodDetail, openPeriodId]);

  // ── Stats (reference: open period if any, else the latest non-draft period) ──
  const stats = useMemo(() => {
    if (openPeriodId && openPeriod) {
      return {
        netTotal: payslips.reduce((sum, p) => sum + p.netPay, 0),
        employeesPaid: payslips.filter((p) => p.status === "PAID").length,
        pendingCount: payslips.filter((p) => p.status === "PENDING").length,
        payslipCount: payslips.length,
      };
    }
    const ref = periods.find((p) => p.status !== "DRAFT");
    if (!ref) return { netTotal: 0, employeesPaid: 0, pendingCount: 0, payslipCount: 0 };
    return {
      netTotal: ref.netTotal,
      employeesPaid: ref.status === "PAID" ? ref.payslipCount : 0,
      pendingCount: ref.status === "PROCESSING" ? ref.payslipCount : 0,
      payslipCount: ref.payslipCount,
    };
  }, [openPeriodId, openPeriod, payslips, periods]);

  // ── Period create / edit ──
  function openCreateDialog() {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    setForm({
      name: ym,
      startDate: `${ym}-01`,
      endDate: `${ym}-${String(lastDay).padStart(2, "0")}`,
    });
    setCreateOpen(true);
  }

  async function createPeriod() {
    const name = form.name.trim();
    if (name.length < 4) {
      toast({ title: t("payroll.invalidName"), variant: "destructive" });
      return;
    }
    if (!form.startDate || !form.endDate) {
      toast({ title: t("payroll.invalidDates"), variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/payroll/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, startDate: form.startDate, endDate: form.endDate }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("common.created"), description: name });
      setCreateOpen(false);
      await loadPeriods();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  function openEditPeriodDialog() {
    if (!openPeriod) return;
    setEditForm({
      name: openPeriod.name,
      startDate: openPeriod.startDate.slice(0, 10),
      endDate: openPeriod.endDate.slice(0, 10),
    });
    setEditOpen(true);
  }

  async function savePeriodEdit() {
    if (!openPeriod) return;
    const name = editForm.name.trim();
    if (name.length < 4) {
      toast({ title: t("payroll.invalidName"), variant: "destructive" });
      return;
    }
    if (!editForm.startDate || !editForm.endDate) {
      toast({ title: t("payroll.invalidDates"), variant: "destructive" });
      return;
    }
    setEditSaving(true);
    try {
      const res = await fetch(`/api/payroll/periods/${openPeriod.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, startDate: editForm.startDate, endDate: editForm.endDate }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("common.updated"), description: name });
      setEditOpen(false);
      await refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setEditSaving(false);
    }
  }

  // ── Period delete ──
  async function runDeletePeriod() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/payroll/periods/${deleteTarget.id}`, { method: "DELETE" });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteTarget.name });
      setDeleteTarget(null);
      await loadPeriods();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  // ── Workflow: generate / approve all / pay all ──
  async function runWorkflow(kind: ConfirmKind) {
    if (!openPeriod) return;
    setActionBusy(true);
    try {
      const endpoint =
        kind === "generate" ? "generate" : kind === "approveAll" ? "approve" : "pay";
      const res = await fetch(`/api/payroll/periods/${openPeriod.id}/${endpoint}`, { method: "POST" });
      const data: { error?: string; generated?: number; approved?: number; paid?: number } = await res
        .json()
        .catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      const count = data.generated ?? data.approved ?? data.paid;
      const title =
        kind === "generate"
          ? t("payroll.generateDone")
          : kind === "approveAll"
            ? t("payroll.approveDone")
            : t("payroll.payDone");
      toast({ title, description: typeof count === "number" ? String(count) : undefined });
      setConfirmKind(null);
      await refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setActionBusy(false);
    }
  }

  // ── Payslip adjust / approve ──
  function openRowDialog(row: PayrollRow) {
    setEditRow(row);
    setRowForm({
      allowances: row.allowances,
      bonus: row.bonus,
      deductions: row.deductions,
      note: row.note ?? "",
    });
  }

  const rowPreviewNet = useMemo(() => {
    if (!editRow) return 0;
    const tax = Math.round(
      Math.max(0, editRow.baseSalary + rowForm.allowances + rowForm.bonus - rowForm.deductions) * 0.02
    );
    return editRow.baseSalary + rowForm.allowances + rowForm.bonus + editRow.overtimePay - rowForm.deductions - tax;
  }, [editRow, rowForm]);

  async function saveRow() {
    if (!editRow) return;
    setRowSaving(true);
    try {
      const res = await fetch(`/api/payroll/rows/${editRow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allowances: rowForm.allowances,
          bonus: rowForm.bonus,
          deductions: rowForm.deductions,
          note: rowForm.note.trim() || null,
        }),
      });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("common.updated"), description: editRow.employee.employeeNo });
      setEditRow(null);
      await refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setRowSaving(false);
    }
  }

  async function approveRow(row: PayrollRow) {
    setApprovingId(row.id);
    try {
      const res = await fetch(`/api/payroll/rows/${row.id}/approve`, { method: "POST" });
      const data: { error?: string } = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("payroll.payslipApproved"), description: row.employee.employeeNo });
      await refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setApprovingId(null);
    }
  }

  // ── View helpers ──
  function openPeriodView(id: string) {
    setOpenPeriodId(id);
    setOpenPeriod(null);
    setPayslips([]);
    void loadPeriodDetail(id);
  }

  function closePeriodView() {
    setOpenPeriodId(null);
    setOpenPeriod(null);
    setPayslips([]);
  }

  const iconBtn =
    "h-11 w-11 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground sm:h-8 sm:w-8";
  const actionBtn = "h-11 sm:h-9";

  const confirmCfg = confirmKind ? CONFIRM_MAP[confirmKind] : null;

  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-6">
      {/* ── Header ── */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            <T k="payroll.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="payroll.subtitle" />
          </p>
        </div>
        <Button onClick={openCreateDialog} className="h-11 sm:h-9">
          <Plus className="mr-2 h-4 w-4" aria-hidden />
          <T k="payroll.newPeriod" />
        </Button>
      </header>

      {/* ── Status hint ── */}
      <div className="flex items-start gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <T k="payroll.statusHint" />
      </div>

      {/* ── Stats ── */}
      <section aria-label={t("payroll.title")} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard icon={Wallet} labelKey="payroll.netTotal" value={formatMoney(stats.netTotal)} loading={loading} />
        <StatCard icon={Users} labelKey="payroll.employeesPaid" value={String(stats.employeesPaid)} loading={loading} />
        <StatCard icon={Clock} labelKey="payroll.pendingCount" value={String(stats.pendingCount)} loading={loading} />
        <StatCard icon={ReceiptText} labelKey="payroll.payslips" value={String(stats.payslipCount)} loading={loading} />
      </section>

      {openPeriodId ? (
        <section className="space-y-4">
          {/* ── Period detail header ── */}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" onClick={closePeriodView} className="h-11 sm:h-9">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
              <T k="common.back" />
            </Button>
          </div>

          <Card className="glass-card gap-4 rounded-xl border-0 py-4 sm:py-6">
            <CardContent className="space-y-4 px-4 sm:px-6">
              {detailLoading && !openPeriod ? (
                <div className="space-y-2">
                  <Skeleton className="h-6 w-40" />
                  <Skeleton className="h-4 w-64" />
                </div>
              ) : openPeriod ? (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{openPeriod.name}</h2>
                      <StatusBadge status={openPeriod.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(openPeriod.startDate)} – {formatDate(openPeriod.endDate)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {openPeriod.status === "DRAFT" && (
                      <>
                        <Button variant="outline" onClick={openEditPeriodDialog} className={actionBtn}>
                          <Pencil className="mr-2 h-4 w-4" aria-hidden />
                          <T k="payroll.editPeriod" />
                        </Button>
                        <Button onClick={() => setConfirmKind("generate")} className={actionBtn}>
                          <Sparkles className="mr-2 h-4 w-4" aria-hidden />
                          <T k="payroll.generate" />
                        </Button>
                      </>
                    )}
                    {openPeriod.status === "PROCESSING" && (
                      <Button onClick={() => setConfirmKind("approveAll")} className={actionBtn}>
                        <CheckCheck className="mr-2 h-4 w-4" aria-hidden />
                        <T k="payroll.approvePeriod" />
                      </Button>
                    )}
                    {openPeriod.status === "APPROVED" && (
                      <Button onClick={() => setConfirmKind("payAll")} className={actionBtn}>
                        <Banknote className="mr-2 h-4 w-4" aria-hidden />
                        <T k="payroll.payAll" />
                      </Button>
                    )}
                    <Button asChild variant="outline" className={actionBtn}>
                      <a href={`/api/payroll/periods/${openPeriod.id}/export`}>
                        <FileDown className="mr-2 h-4 w-4" aria-hidden />
                        <T k="payroll.downloadCsv" />
                      </a>
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* ── Payslips table ── */}
          <Card className="glass-card gap-4 rounded-xl border-0 py-4 sm:py-6">
            <CardContent className="space-y-4 px-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  <T k="payroll.payslips" />
                </h3>
                {payslips.length > 0 && (
                  <Badge variant="secondary">{payslips.length}</Badge>
                )}
              </div>
              <div className="max-h-[420px] overflow-auto rounded-lg border">
                <Table className="min-w-[980px]">
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead>
                        <T k="common.employee" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.baseSalary" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.allowances" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.overtimePay" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.bonus" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.deductions" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.tax" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.netPay" />
                      </TableHead>
                      <TableHead>
                        <T k="common.status" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="common.actions" />
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detailLoading ? (
                      <TableSkeletonRows cols={10} />
                    ) : payslips.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10}>
                          <EmptyState icon={ReceiptText} textKey="payroll.emptyPayslips" />
                        </TableCell>
                      </TableRow>
                    ) : (
                      payslips.map((row) => {
                        const pending = row.status === "PENDING";
                        const busy = approvingId === row.id;
                        return (
                          <TableRow key={row.id}>
                            <TableCell>
                              <div className="font-medium">
                                <BiText
                                  en={`${row.employee.firstName} ${row.employee.lastName}`}
                                  my={row.employee.fullNameMy}
                                />
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {row.employee.employeeNo}
                                {row.employee.position && (
                                  <>
                                    {" · "}
                                    <BiText
                                      en={row.employee.position.title}
                                      my={row.employee.position.titleMy}
                                    />
                                  </>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.baseSalary} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.allowances} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.overtimePay} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.bonus} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.deductions} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.taxAmount} />
                            </TableCell>
                            <TableCell className="text-right">
                              <Money value={row.netPay} bold />
                            </TableCell>
                            <TableCell>
                              <StatusBadge status={row.status} />
                            </TableCell>
                            <TableCell className="text-right">
                              {pending ? (
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className={iconBtn}
                                    aria-label={`${t("payroll.editPayslip")} ${row.employee.employeeNo}`}
                                    title={t("payroll.editPayslip")}
                                    onClick={() => openRowDialog(row)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className={iconBtn}
                                    disabled={busy}
                                    aria-label={`${t("payroll.approve")} ${row.employee.employeeNo}`}
                                    title={t("payroll.approve")}
                                    onClick={() => void approveRow(row)}
                                  >
                                    {busy ? (
                                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                    ) : (
                                      <Check className="h-4 w-4" />
                                    )}
                                  </Button>
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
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
        </section>
      ) : (
        <section className="space-y-4">
          {/* ── Periods table ── */}
          <Card className="glass-card gap-4 rounded-xl border-0 py-4 sm:py-6">
            <CardContent className="space-y-4 px-4 sm:px-6">
              <div className="overflow-x-auto">
                <Table className="min-w-[720px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        <T k="common.period" />
                      </TableHead>
                      <TableHead className="text-center">
                        <T k="payroll.payslips" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="payroll.netTotal" />
                      </TableHead>
                      <TableHead>
                        <T k="common.status" />
                      </TableHead>
                      <TableHead className="text-right">
                        <T k="common.actions" />
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      <TableSkeletonRows cols={5} />
                    ) : periods.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5}>
                          <EmptyState icon={Wallet} textKey="payroll.emptyPeriods" />
                        </TableCell>
                      </TableRow>
                    ) : (
                      periods.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>
                            <div className="font-medium">{p.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatDate(p.startDate)} – {formatDate(p.endDate)}
                            </div>
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge variant="secondary" className="gap-1">
                              <Users className="h-3 w-3" aria-hidden />
                              {p.payslipCount}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Money value={p.netTotal} />
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={p.status} />
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="outline"
                                onClick={() => openPeriodView(p.id)}
                                className="h-11 px-3 sm:h-8 sm:px-3"
                              >
                                <FolderOpen className="mr-1.5 h-4 w-4" aria-hidden />
                                <T k="payroll.openPeriod" />
                              </Button>
                              {p.status === "DRAFT" && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className={iconBtn}
                                  aria-label={`${t("common.delete")} ${p.name}`}
                                  title={t("common.delete")}
                                  onClick={() => setDeleteTarget(p)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      {/* ── Create period dialog ── */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <T k="payroll.newPeriod" />
            </DialogTitle>
            <DialogDescription>
              <T k="payroll.newPeriodDesc" />
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="period-name">
                <T k="payroll.periodName" />
              </Label>
              <Input
                id="period-name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="2025-01"
                autoFocus
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="period-start">
                  <T k="payroll.startDate" />
                </Label>
                <Input
                  id="period-start"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="period-end">
                  <T k="payroll.endDate" />
                </Label>
                <Input
                  id="period-end"
                  type="date"
                  value={form.endDate}
                  min={form.startDate || undefined}
                  onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving} className="h-11 sm:h-9">
              <T k="common.cancel" />
            </Button>
            <Button onClick={() => void createPeriod()} disabled={saving} className="h-11 sm:h-9">
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="payroll.createPeriod" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit period dialog (DRAFT only) ── */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <T k="payroll.editPeriod" />
            </DialogTitle>
            <DialogDescription>
              <T k="payroll.editPeriodDesc" />
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="period-edit-name">
                <T k="payroll.periodName" />
              </Label>
              <Input
                id="period-edit-name"
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                autoFocus
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="period-edit-start">
                  <T k="payroll.startDate" />
                </Label>
                <Input
                  id="period-edit-start"
                  type="date"
                  value={editForm.startDate}
                  onChange={(e) => setEditForm((f) => ({ ...f, startDate: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="period-edit-end">
                  <T k="payroll.endDate" />
                </Label>
                <Input
                  id="period-edit-end"
                  type="date"
                  value={editForm.endDate}
                  min={editForm.startDate || undefined}
                  onChange={(e) => setEditForm((f) => ({ ...f, endDate: e.target.value }))}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={editSaving} className="h-11 sm:h-9">
              <T k="common.cancel" />
            </Button>
            <Button onClick={() => void savePeriodEdit()} disabled={editSaving} className="h-11 sm:h-9">
              {editSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.saveChanges" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Edit payslip dialog (PENDING only) ── */}
      <Dialog open={!!editRow} onOpenChange={(open) => !open && setEditRow(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <T k="payroll.editPayslip" />
            </DialogTitle>
            <DialogDescription>
              {editRow ? (
                <>
                  <BiText
                    en={`${editRow.employee.firstName} ${editRow.employee.lastName}`}
                    my={editRow.employee.fullNameMy}
                  />{" "}
                  · {editRow.employee.employeeNo}
                </>
              ) : (
                ""
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="row-allowances">
                  <T k="payroll.allowances" />
                </Label>
                <Input
                  id="row-allowances"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={rowForm.allowances}
                  onChange={(e) =>
                    setRowForm((f) => ({ ...f, allowances: toNonNegativeInt(e.target.value) }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="row-bonus">
                  <T k="payroll.bonus" />
                </Label>
                <Input
                  id="row-bonus"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={rowForm.bonus}
                  onChange={(e) => setRowForm((f) => ({ ...f, bonus: toNonNegativeInt(e.target.value) }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="row-deductions">
                  <T k="payroll.deductions" />
                </Label>
                <Input
                  id="row-deductions"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={rowForm.deductions}
                  onChange={(e) =>
                    setRowForm((f) => ({ ...f, deductions: toNonNegativeInt(e.target.value) }))
                  }
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="row-note">
                <T k="common.note" />
              </Label>
              <Textarea
                id="row-note"
                rows={2}
                value={rowForm.note}
                onChange={(e) => setRowForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>

            {editRow && (
              <div className="space-y-1 rounded-lg border bg-muted/40 p-3">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    <T k="payroll.netPreview" />
                  </span>
                  <Money value={rowPreviewNet} bold />
                </div>
                <p className="text-xs text-muted-foreground">
                  <T k="payroll.taxNote" />
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditRow(null)} disabled={rowSaving} className="h-11 sm:h-9">
              <T k="common.cancel" />
            </Button>
            <Button onClick={() => void saveRow()} disabled={rowSaving} className="h-11 sm:h-9">
              {rowSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.saveChanges" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Delete period confirmation (list view) ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <T k="payroll.deletePeriodTitle" />
            </AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget && <span className="font-medium text-foreground">{deleteTarget.name}</span>}
              <span className="mt-2 block">
                <T k="payroll.deletePeriodWarn" />
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault(); // keep the dialog open until the request settles
                void runDeletePeriod();
              }}
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              <T k="common.delete" />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Workflow confirmation (generate / approve all / pay all) ── */}
      <AlertDialog open={!!confirmKind} onOpenChange={(open) => !open && setConfirmKind(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmCfg && <T k={confirmCfg.titleKey} />}</AlertDialogTitle>
            <AlertDialogDescription>{confirmCfg && <T k={confirmCfg.descKey} />}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={actionBusy}>
              <T k="common.cancel" />
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={actionBusy}
              onClick={(e) => {
                e.preventDefault();
                if (confirmKind) void runWorkflow(confirmKind);
              }}
            >
              {actionBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
              {confirmKind === "generate" && <T k="payroll.generate" />}
              {confirmKind === "approveAll" && <T k="payroll.approvePeriod" />}
              {confirmKind === "payAll" && <T k="payroll.payAll" />}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
