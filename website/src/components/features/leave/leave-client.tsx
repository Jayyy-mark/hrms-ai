"use client";

import * as React from "react";
import {
  Alert,
  AlertDescription,
} from "@/components/ui/alert";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { MmText } from "@/components/shared/mm-text";
import { useT } from "@/lib/i18n";
import { formatDate } from "@/lib/constants";
import { useToast } from "@/hooks/use-toast";
import { useWebsiteRealtime } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";
import {
  CalendarDays,
  CalendarPlus,
  Check,
  Clock,
  Info,
  Pencil,
  Plus,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";

// ─────────────────────────── Types ───────────────────────────

export type LeaveFlags = {
  canReview: boolean;
  canManageTypes: boolean;
  hasProfile: boolean;
  employeeId: string | null;
};

type LeaveTypeRow = {
  id: string;
  name: string;
  nameMy: string | null;
  defaultDays: number;
  isPaid: boolean;
  requiresDocument: boolean;
  color: string;
  isActive: boolean;
};

type BalanceRow = {
  id: string;
  entitledDays: number;
  usedDays: number;
  remaining: number;
  leaveType: {
    id: string;
    name: string;
    nameMy: string | null;
    color: string;
    defaultDays: number;
    isPaid: boolean;
  };
};

type RequestRow = {
  id: string;
  employeeId: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string;
  reviewNote: string | null;
  createdAt: string;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    fullNameMy: string | null;
    employeeNo: string;
  };
  leaveType: { id: string; name: string; color: string; nameMy: string | null };
  reviewedBy: { id: string; name: string } | null;
};

type TypeForm = {
  name: string;
  nameMy: string;
  defaultDays: string;
  isPaid: boolean;
  requiresDocument: boolean;
  color: string;
};

const PAGE_SIZE = 10;
const MS_PER_DAY = 86_400_000;
const DEFAULT_TYPE_COLOR = "#20A070";
const EMPTY_TYPE_FORM: TypeForm = {
  name: "",
  nameMy: "",
  defaultDays: "10",
  isPaid: true,
  requiresDocument: false,
  color: DEFAULT_TYPE_COLOR,
};

// ─────────────────────────── Helpers ───────────────────────────

function fmtDays(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function empName(e: { firstName: string; lastName: string }): string {
  return `${e.firstName} ${e.lastName}`.trim();
}

/** Client-side Mon–Fri inclusive count. Returns null for an invalid range. */
function countBusinessDays(start: string, end: string): number | null {
  if (!start || !end) return null;
  const s = new Date(`${start}T00:00:00.000Z`).getTime();
  const e = new Date(`${end}T00:00:00.000Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return null;
  let count = 0;
  for (let t = s; t <= e; t += MS_PER_DAY) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
  }
  return count;
}

const STATUS_META: Record<string, { variant: "secondary" | "destructive" | "outline" | "success" | "warning" }> = {
  PENDING: { variant: "warning" },
  APPROVED: { variant: "success" },
  REJECTED: { variant: "destructive" },
  CANCELLED: { variant: "outline" },
};

function StatusBadge({ status }: { status: string }) {
  const { t, isMy } = useT();
  return (
    <Badge variant={STATUS_META[status]?.variant ?? "outline"} className={isMy ? "mm-text" : ""}>
      {t(`status.${status}`)}
    </Badge>
  );
}

function TypeDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-2.5 w-2.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: color || DEFAULT_TYPE_COLOR }}
    />
  );
}

function EmptyState({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

function TypeName({ t, className }: { t: { name: string; nameMy: string | null; color: string }; className?: string }) {
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <TypeDot color={t.color} />
      <span className="truncate font-medium">{t.name}</span>
      {t.nameMy ? (
        <MmText className="text-xs text-muted-foreground">{t.nameMy}</MmText>
      ) : null}
    </span>
  );
}

// ─────────────────────────── Component ───────────────────────────

export function LeaveClient({ flags }: { flags: LeaveFlags }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();

  // Data
  const [balances, setBalances] = React.useState<BalanceRow[] | null>(null);
  const [requests, setRequests] = React.useState<RequestRow[] | null>(null);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [pending, setPending] = React.useState<RequestRow[] | null>(null);
  const [types, setTypes] = React.useState<LeaveTypeRow[] | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  // New request dialog
  const [newOpen, setNewOpen] = React.useState(false);
  const [form, setForm] = React.useState({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });
  const [submitting, setSubmitting] = React.useState(false);

  // Reject dialog
  const [rejectTarget, setRejectTarget] = React.useState<RequestRow | null>(null);
  const [rejectNote, setRejectNote] = React.useState("");

  // Leave type dialog + delete confirm
  const [typeDialogOpen, setTypeDialogOpen] = React.useState(false);
  const [editingType, setEditingType] = React.useState<LeaveTypeRow | null>(null);
  const [typeForm, setTypeForm] = React.useState<TypeForm>(EMPTY_TYPE_FORM);
  const [savingType, setSavingType] = React.useState(false);
  const [deleteTarget, setDeleteTarget] = React.useState<LeaveTypeRow | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // ── Loaders (fetch().then style) ────────────────────────────────

  const loadBalances = React.useCallback(() => {
    fetch("/api/leave/balances")
      .then((r) => r.json())
      .then((d: { balances?: BalanceRow[] }) => setBalances(d.balances ?? []))
      .catch(() => setBalances([]));
  }, []);

  const loadRequests = React.useCallback(() => {
    fetch(`/api/leave/requests?page=${page}&pageSize=${PAGE_SIZE}`)
      .then((r) => r.json())
      .then((d: { requests?: RequestRow[]; total?: number }) => {
        setRequests(d.requests ?? []);
        setTotal(d.total ?? 0);
      })
      .catch(() => {
        setRequests([]);
        setTotal(0);
      });
  }, [page]);

  const loadPending = React.useCallback(() => {
    fetch("/api/leave/requests?status=PENDING&pageSize=100")
      .then((r) => r.json())
      .then((d: { requests?: RequestRow[] }) => setPending(d.requests ?? []))
      .catch(() => setPending([]));
  }, []);

  const loadTypes = React.useCallback(() => {
    fetch("/api/leave/types?includeInactive=true")
      .then((r) => r.json())
      .then((d: { types?: LeaveTypeRow[] }) => setTypes(d.types ?? []))
      .catch(() => setTypes([]));
  }, []);

  React.useEffect(() => {
    loadBalances();
  }, [loadBalances]);

  React.useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  React.useEffect(() => {
    if (flags.canReview) loadPending();
  }, [flags.canReview, loadPending]);

  React.useEffect(() => {
    if (flags.canManageTypes) loadTypes();
  }, [flags.canManageTypes, loadTypes]);

  const refreshAll = React.useCallback(() => {
    loadBalances();
    loadRequests();
    if (flags.canReview) loadPending();
    if (flags.canManageTypes) loadTypes();
  }, [flags.canReview, flags.canManageTypes, loadBalances, loadRequests, loadPending, loadTypes]);

  useWebsiteRealtime(
    "leave_request",
    React.useCallback(() => {
      refreshAll();
    }, [refreshAll])
  );

  const bizDays = React.useMemo(
    () => countBusinessDays(form.startDate, form.endDate),
    [form.startDate, form.endDate]
  );

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // ── Actions ─────────────────────────────────────────────────────

  const submitNewRequest = () => {
    if (!form.leaveTypeId) {
      toast({ title: "Please select a leave type", variant: "destructive" });
      return;
    }
    if (bizDays === null || bizDays <= 0) {
      toast({ title: "Pick a valid range with at least one business day", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    fetch("/api/leave/requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }: { ok: boolean; d: { error?: string } }) => {
        setSubmitting(false);
        if (!ok) {
          toast({
            title: t("common.error"),
            description: d?.error ?? "Something went wrong",
            variant: "destructive",
          });
          return;
        }
        toast({
          title: t("common.created"),
          description: `${fmtDays(bizDays)} business day(s) awaiting approval.`,
        });
        setNewOpen(false);
        setForm({ leaveTypeId: "", startDate: "", endDate: "", reason: "" });
        refreshAll();
      })
      .catch(() => {
        setSubmitting(false);
        toast({ title: t("common.error"), variant: "destructive" });
      });
  };

  const review = (id: string, action: "APPROVE" | "REJECT" | "CANCEL", note?: string) => {
    setBusyId(id);
    fetch(`/api/leave/requests/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(note ? { action, reviewNote: note } : { action }),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }: { ok: boolean; d: { error?: string } }) => {
        setBusyId(null);
        if (!ok) {
          toast({ title: t("common.error"), description: d?.error ?? "Something went wrong", variant: "destructive" });
          return;
        }
        toast({
          title:
            action === "APPROVE" ? t("status.APPROVED") : action === "REJECT" ? t("status.REJECTED") : t("status.CANCELLED"),
        });
        setRejectTarget(null);
        setRejectNote("");
        refreshAll();
      })
      .catch(() => {
        setBusyId(null);
        toast({ title: t("common.error"), variant: "destructive" });
      });
  };

  const saveType = () => {
    const name = typeForm.name.trim();
    if (!name) {
      toast({ title: t("common.required"), variant: "destructive" });
      return;
    }
    const defaultDays = Number(typeForm.defaultDays);
    if (!Number.isInteger(defaultDays) || defaultDays <= 0) {
      toast({ title: "Default days must be a positive whole number", variant: "destructive" });
      return;
    }
    setSavingType(true);
    const payload = {
      name,
      nameMy: typeForm.nameMy.trim() || null,
      defaultDays,
      isPaid: typeForm.isPaid,
      requiresDocument: typeForm.requiresDocument,
      color: typeForm.color,
    };
    fetch(editingType ? `/api/leave/types/${editingType.id}` : "/api/leave/types", {
      method: editingType ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }: { ok: boolean; d: { error?: string } }) => {
        setSavingType(false);
        if (!ok) {
          toast({
            title: t("common.error"),
            description: d?.error ?? "Something went wrong",
            variant: "destructive",
          });
          return;
        }
        toast({ title: editingType ? t("common.updated") : t("common.created") });
        setTypeDialogOpen(false);
        loadTypes();
        loadBalances();
      })
      .catch(() => {
        setSavingType(false);
        toast({ title: t("common.error"), variant: "destructive" });
      });
  };

  const confirmDeleteType = () => {
    if (!deleteTarget) return;
    setDeleting(true);
    fetch(`/api/leave/types/${deleteTarget.id}`, { method: "DELETE" })
      .then((r) => r.json().then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }: { ok: boolean; d: { error?: string } }) => {
        setDeleting(false);
        if (!ok) {
          toast({ title: t("common.error"), description: d?.error ?? "Something went wrong", variant: "destructive" });
          return;
        }
        toast({ title: t("common.deleted") });
        setDeleteTarget(null);
        loadTypes();
        loadBalances();
      })
      .catch(() => {
        setDeleting(false);
        toast({ title: t("common.error"), variant: "destructive" });
      });
  };

  const openCreateType = () => {
    setEditingType(null);
    setTypeForm(EMPTY_TYPE_FORM);
    setTypeDialogOpen(true);
  };

  const openEditType = (t: LeaveTypeRow) => {
    setEditingType(t);
    setTypeForm({
      name: t.name,
      nameMy: t.nameMy ?? "",
      defaultDays: String(t.defaultDays),
      isPaid: t.isPaid,
      requiresDocument: t.requiresDocument,
      color: t.color || DEFAULT_TYPE_COLOR,
    });
    setTypeDialogOpen(true);
  };

  // ── Sections ────────────────────────────────────────────────────

  const balanceSection = (
    <section aria-labelledby="my-balance-heading" className="space-y-3">
      <h2 id="my-balance-heading" className="text-lg font-semibold">
        {t("leave.balances")}
      </h2>
      {!flags.hasProfile ? (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            No employee profile is linked to your account, so leave balances are unavailable.
            Please contact HR to get your profile linked.
          </AlertDescription>
        </Alert>
      ) : balances === null ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : balances.length === 0 ? (
        <Card className="glass-card border-0">
          <EmptyState
            icon={CalendarDays}
            title="No leave types configured"
            hint="Once HR adds leave types, your yearly balance will appear here."
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {balances.map((b) => {
            const usedPct =
              b.entitledDays > 0 ? Math.min(100, Math.max(0, (b.usedDays / b.entitledDays) * 100)) : 0;
            return (
              <Card key={b.id} className="glass-card border-0">
                <CardContent className="p-5">
                  <div className="flex items-center gap-2">
                    <TypeDot color={b.leaveType.color} />
                    <p className="font-medium leading-none">{b.leaveType.name}</p>
                    {b.leaveType.nameMy ? (
                      <MmText className="text-xs text-muted-foreground">{b.leaveType.nameMy}</MmText>
                    ) : null}
                  </div>
                  <p className="mt-4 text-3xl font-semibold tracking-tight">
                    {fmtDays(b.remaining)}
                    <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                      / {fmtDays(b.entitledDays)} {t("leave.days")}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fmtDays(b.usedDays)} {t("leave.days")} · {t("leave.used")}
                  </p>
                  <Progress
                    value={usedPct}
                    aria-label={`${b.leaveType.name} usage`}
                    className="mt-3 h-2 bg-muted"
                  />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );

  const requestsSection = (
    <Card className="glass-card border-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base font-semibold">{t("leave.myRequests")}</CardTitle>
          <CardDescription>Your leave history and pending requests.</CardDescription>
        </div>
        <Button onClick={() => setNewOpen(true)} disabled={!flags.hasProfile}>
          <CalendarPlus className="mr-2 h-4 w-4" />
          {t("leave.request")}
        </Button>
      </CardHeader>
      <CardContent className="p-0 pb-2">
        {requests === null ? (
          <ListSkeleton />
        ) : requests.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No leave requests yet"
            hint={flags.hasProfile ? "Submit your first request with the button above." : "Available once your employee profile is linked."}
          />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("leave.leaveType")}</TableHead>
                  <TableHead>{t("common.date")}</TableHead>
                  <TableHead>{t("leave.days")}</TableHead>
                  <TableHead>{t("common.status")}</TableHead>
                  <TableHead>{t("leave.review")}</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="w-24 text-right">{t("common.actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <TypeName t={r.leaveType} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDate(r.startDate)} → {formatDate(r.endDate)}
                    </TableCell>
                    <TableCell>{fmtDays(r.days)}</TableCell>
                    <TableCell>
                      <StatusBadge status={r.status} />
                    </TableCell>
                    <TableCell className="max-w-48">
                      {r.reviewedBy ? (
                        <div className="min-w-0">
                          <p className="truncate text-sm">{r.reviewedBy.name}</p>
                          {r.reviewNote ? (
                            <p className="line-clamp-1 text-xs text-muted-foreground">{r.reviewNote}</p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(r.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      {r.status === "PENDING" && flags.employeeId === r.employeeId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === r.id}
                          onClick={() => review(r.id, "CANCEL")}
                        >
                          {busyId === r.id ? "Cancelling…" : t("leave.cancel")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="text-sm text-muted-foreground">
                {t("common.pageOf")
                  .replace("{page}", String(page))
                  .replace("{pages}", String(totalPages))}{' '}
                · {total} request{total === 1 ? "" : "s"}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className={isMy ? "mm-text" : ""}
                >
                  {t("common.previous")}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className={isMy ? "mm-text" : ""}
                >
                  {t("common.next")}
                </Button>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );

  const pendingSection = flags.canReview ? (
    <Card className="glass-card border-0">
      <CardHeader className="space-y-0 pb-4">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base font-semibold">{t("leave.pendingApprovals")}</CardTitle>
          <Badge>{pending?.length ?? 0}</Badge>
        </div>
        <CardDescription>Requests from all employees waiting for your decision.</CardDescription>
      </CardHeader>
      <CardContent>
        {pending === null ? (
          <ListSkeleton />
        ) : pending.length === 0 ? (
          <EmptyState icon={Clock} title="No pending approvals" hint="You are all caught up." />
        ) : (
          <div className="max-h-96 space-y-3 overflow-y-auto pr-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-1.5">
            {pending.map((r) => (
              <div
                key={r.id}
                className="flex flex-col gap-3 rounded-lg border bg-card/60 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{empName(r.employee)}</p>
                    {r.employee.fullNameMy ? (
                      <MmText className="text-sm text-muted-foreground">{r.employee.fullNameMy}</MmText>
                    ) : null}
                    <span className="text-xs text-muted-foreground">{r.employee.employeeNo}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                    <TypeName t={r.leaveType} />
                    <span aria-hidden>·</span>
                    <span className="whitespace-nowrap">
                      {formatDate(r.startDate)} → {formatDate(r.endDate)}
                    </span>
                    <span aria-hidden>·</span>
                    <span className="font-medium text-foreground">{fmtDays(r.days)} {t("leave.days")}</span>
                  </div>
                  {r.reason ? (
                    <p className="line-clamp-2 text-sm text-muted-foreground">{r.reason}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button
                    size="sm"
                    disabled={busyId === r.id}
                    onClick={() => review(r.id, "APPROVE")}
                  >
                    <Check className="mr-1 h-3.5 w-3.5" />
                    {t("leave.approve")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === r.id}
                    onClick={() => {
                      setRejectTarget(r);
                      setRejectNote("");
                    }}
                  >
                    <X className="mr-1 h-3.5 w-3.5" />
                    {t("leave.reject")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  ) : null;

  const myLeave = (
    <>
      {balanceSection}
      {requestsSection}
      {pendingSection}
    </>
  );

  const typesSection = (
    <Card className="glass-card border-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="text-base font-semibold">{t("leave.tabTypes")}</CardTitle>
          <CardDescription>Configure categories, yearly entitlements and colors.</CardDescription>
        </div>
        <Button onClick={openCreateType}>
          <Plus className="mr-2 h-4 w-4" />
          {t("leave.addType")}
        </Button>
      </CardHeader>
      <CardContent className="p-0 pb-2">
        {types === null ? (
          <ListSkeleton />
        ) : types.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No leave types yet"
            hint="Create your first leave type to start tracking balances."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("leave.leaveType")}</TableHead>
                <TableHead>{t("leave.defaultDays")}</TableHead>
                <TableHead>{t("leave.isPaid")}</TableHead>
                <TableHead>{t("leave.requiresDocument")}</TableHead>
                <TableHead>{t("common.status")}</TableHead>
                <TableHead className="w-28 text-right">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {types.map((ty) => (
                <TableRow key={ty.id}>
                  <TableCell>
                    <TypeName t={ty} />
                  </TableCell>
                  <TableCell>{ty.defaultDays}</TableCell>
                  <TableCell>
                    <Badge variant={ty.isPaid ? "secondary" : "outline"}>
                      {ty.isPaid ? t("status.PAID") : t("common.unpaid")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {ty.requiresDocument ? (
                      <Badge variant="outline">{t("common.required")}</Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={ty.isActive ? "default" : "outline"}>
                      {ty.isActive ? t("common.active") : t("common.inactive")}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${t("common.edit")} ${ty.name}`}
                        onClick={() => openEditType(ty)}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${t("common.delete")} ${ty.name}`}
                        className="text-destructive hover:text-destructive"
                        onClick={() => setDeleteTarget(ty)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      {flags.canManageTypes ? (
        <Tabs defaultValue="my-leave">
          <TabsList>
            <TabsTrigger value="my-leave">My Leave</TabsTrigger>
            <TabsTrigger value="types">Leave Types</TabsTrigger>
          </TabsList>
          <TabsContent value="my-leave" className="mt-6 space-y-6">
            {myLeave}
          </TabsContent>
          <TabsContent value="types" className="mt-6">
            {typesSection}
          </TabsContent>
        </Tabs>
      ) : (
        <div className="space-y-6">{myLeave}</div>
      )}

      {/* New request dialog */}
      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("leave.request")}</DialogTitle>
            <DialogDescription>
              Weekends are excluded from the duration automatically.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-2">
              <Label htmlFor="lr-type">{t("leave.leaveType")}</Label>
              <Select
                value={form.leaveTypeId}
                onValueChange={(v) => setForm((f) => ({ ...f, leaveTypeId: v }))}
              >
                <SelectTrigger id="lr-type" className="w-full">
                  <SelectValue placeholder={t("common.select")} />
                </SelectTrigger>
                <SelectContent>
                  {(balances ?? []).map((b) => (
                    <SelectItem key={b.leaveType.id} value={b.leaveType.id}>
                      <span className={isMy ? "mm-text" : ""}>
                        {bi(b.leaveType.name, b.leaveType.nameMy)} — {fmtDays(Math.max(0, b.remaining))}{" "}
                        {t("leave.remaining").toLowerCase()}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="lr-start">{t("leave.startDate")}</Label>
                <Input
                  id="lr-start"
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="lr-end">{t("leave.endDate")}</Label>
                <Input
                  id="lr-end"
                  type="date"
                  value={form.endDate}
                  min={form.startDate || undefined}
                  onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                />
              </div>
            </div>
            <p
              className={cn(
                "text-sm",
                bizDays === null || bizDays <= 0 ? "text-destructive" : "text-muted-foreground"
              )}
            >
              {form.startDate && form.endDate
                ? bizDays === null || bizDays <= 0
                  ? "Invalid range — no business days selected."
                  : `Duration: ${fmtDays(bizDays)} business day(s)`
                : "Business days are counted Monday to Friday."}
            </p>
            <div className="grid gap-2">
              <Label htmlFor="lr-reason">{t("common.reason")}</Label>
              <Textarea
                id="lr-reason"
                rows={3}
                placeholder="Briefly explain the reason for your leave (min. 5 characters)"
                value={form.reason}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewOpen(false)} disabled={submitting}>
              {t("common.cancel")}
            </Button>
            <Button onClick={submitNewRequest} disabled={submitting}>
              {submitting ? "Submitting…" : t("leave.request")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject dialog */}
      <Dialog
        open={!!rejectTarget}
        onOpenChange={(o) => {
          if (!o) {
            setRejectTarget(null);
            setRejectNote("");
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("leave.reject")}</DialogTitle>
            <DialogDescription>
              {rejectTarget ? (
                <>
                  {empName(rejectTarget.employee)} —{" "}
                  <span className={isMy ? "mm-text" : ""}>
                    {bi(rejectTarget.leaveType.name, rejectTarget.leaveType.nameMy)}
                  </span>
                  , {fmtDays(rejectTarget.days)} {t("leave.days")}
                </>
              ) : (
                ""
              )}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            placeholder={`${t("common.reason")} (${t("common.optional")})`}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            aria-label={t("leave.reviewNote")}
          />
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busyId !== null}
              onClick={() => {
                setRejectTarget(null);
                setRejectNote("");
              }}
            >
              {t("common.back")}
            </Button>
            <Button
              variant="destructive"
              disabled={busyId !== null}
              onClick={() => rejectTarget && review(rejectTarget.id, "REJECT", rejectNote)}
            >
              {busyId ? "Working…" : t("leave.reject")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create / edit leave type dialog */}
      <Dialog open={typeDialogOpen} onOpenChange={setTypeDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingType ? t("common.edit") : t("leave.addType")}</DialogTitle>
            <DialogDescription>
              Default days become the yearly entitlement for employees.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-2">
              <Label htmlFor="lt-name">{t("common.name")}</Label>
              <Input
                id="lt-name"
                value={typeForm.name}
                placeholder="e.g. Annual Leave"
                onChange={(e) => setTypeForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="lt-name-my">Name (Myanmar)</Label>
              <Input
                id="lt-name-my"
                value={typeForm.nameMy}
                placeholder="မြန်မာနာမည်"
                onChange={(e) => setTypeForm((f) => ({ ...f, nameMy: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="lt-days">{t("leave.defaultDays")}</Label>
                <Input
                  id="lt-days"
                  type="number"
                  min={1}
                  value={typeForm.defaultDays}
                  onChange={(e) => setTypeForm((f) => ({ ...f, defaultDays: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="lt-color">Color</Label>
                <div className="flex items-center gap-2">
                  <input
                    id="lt-color"
                    type="color"
                    aria-label="Leave type color"
                    className="h-9 w-12 cursor-pointer rounded-md border bg-transparent p-1"
                    value={typeForm.color}
                    onChange={(e) => setTypeForm((f) => ({ ...f, color: e.target.value }))}
                  />
                  <span className="text-xs uppercase text-muted-foreground">{typeForm.color}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="lt-paid">{t("leave.isPaid")}</Label>
                <p className="text-xs text-muted-foreground">Counts as paid time off</p>
              </div>
              <Switch
                id="lt-paid"
                checked={typeForm.isPaid}
                onCheckedChange={(v) => setTypeForm((f) => ({ ...f, isPaid: v }))}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div className="space-y-0.5">
                <Label htmlFor="lt-doc">{t("leave.requiresDocument")}</Label>
                <p className="text-xs text-muted-foreground">Supporting document needed</p>
              </div>
              <Switch
                id="lt-doc"
                checked={typeForm.requiresDocument}
                onCheckedChange={(v) => setTypeForm((f) => ({ ...f, requiresDocument: v }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTypeDialogOpen(false)} disabled={savingType}>
              {t("common.cancel")}
            </Button>
            <Button onClick={saveType} disabled={savingType}>
              {savingType ? "Saving…" : editingType ? t("common.saveChanges") : t("common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete type confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common.deleteConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              <span className={cn("mb-1 block font-medium text-foreground", isMy && "mm-text")}>
                {deleteTarget?.name}
              </span>
              {t("common.deleteConfirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault();
                confirmDeleteType();
              }}
            >
              {deleting ? "Deleting…" : t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
