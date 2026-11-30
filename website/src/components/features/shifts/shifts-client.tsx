"use client";

// Shifts & Holidays module client UI (Shifts | Assignments | Holidays tabs)
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { MmText } from "@/components/shared/mm-text";
import { T, useT } from "@/lib/i18n";
import { yangonDateString } from "@/lib/yangon-time";
import { cn } from "@/lib/utils";
import {
  CalendarClock,
  CalendarDays,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Sun,
  Trash2,
  UserPlus,
} from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type ShiftRow = {
  id: string;
  name: string;
  nameMy: string | null;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  color: string;
  isActive: boolean;
  _count: { assignments: number };
};

type AssignmentRow = {
  id: string;
  date: string;
  employee: {
    id: string;
    firstName: string;
    lastName: string;
    fullNameMy: string | null;
    employeeNo: string;
  };
  shift: {
    id: string;
    name: string;
    nameMy: string | null;
    color: string;
    startTime: string;
    endTime: string;
  };
};

type HolidayRow = {
  id: string;
  name: string;
  nameMy: string | null;
  date: string;
  isActive: boolean;
};

type LiteEmployee = { id: string; name: string; employeeNo: string };

type ShiftForm = {
  name: string;
  nameMy: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  graceMinutes: string;
  color: string;
  isActive: boolean;
};

type AssignForm = {
  employeeId: string;
  shiftId: string;
  date: string;
};

type HolidayForm = {
  name: string;
  nameMy: string;
  date: string;
  isActive: boolean;
};

// ─── Constants + helpers ─────────────────────────────────────────────

const EMPTY_SHIFT_FORM: ShiftForm = {
  name: "",
  nameMy: "",
  startTime: "09:00",
  endTime: "17:30",
  breakMinutes: "60",
  graceMinutes: "15",
  color: "#20A070",
  isActive: true,
};

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Deterministic "15 Jan 2025" formatting of a Yangon "YYYY-MM-DD" string. */
function formatYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d} ${MONTHS_SHORT[Number(m) - 1] ?? m} ${y}`;
}

/** Yangon "YYYY-MM-DD" for a stored UTC instant. */
function ymdOf(iso: string): string {
  return yangonDateString(new Date(iso));
}

// ─── Small presentational components ─────────────────────────────────

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: ComponentType<{ className?: string }>;
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
}) {
  return (
    <Card className="glass-card border-0 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <Icon className="h-4 w-4 text-primary" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

function EmptyState({
  icon: Icon,
  title,
  hint,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" aria-hidden />
      </div>
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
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

// ─── Main component ──────────────────────────────────────────────────

export function ShiftsClient({ canManage }: { canManage: boolean }) {
  const { t, bi, isMy } = useT();
  const { toast } = useToast();

  const todayStr = yangonDateString(new Date());

  // Data
  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [shiftLoading, setShiftLoading] = useState(true);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [holidayLoading, setHolidayLoading] = useState(true);
  const [dateStr, setDateStr] = useState<string>(todayStr);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [assignmentsLoading, setAssignmentsLoading] = useState(true);
  const [liteEmployees, setLiteEmployees] = useState<LiteEmployee[]>([]);

  // Inline toggles
  const [togglingShiftId, setTogglingShiftId] = useState<string | null>(null);
  const [togglingHolidayId, setTogglingHolidayId] = useState<string | null>(null);

  // Shift dialog
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const [editingShift, setEditingShift] = useState<ShiftRow | null>(null);
  const [shiftForm, setShiftForm] = useState<ShiftForm>(EMPTY_SHIFT_FORM);
  const [shiftSaving, setShiftSaving] = useState(false);

  // Assign dialog
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState<AssignForm>({ employeeId: "", shiftId: "", date: todayStr });
  const [assignSaving, setAssignSaving] = useState(false);
  const [liteLoading, setLiteLoading] = useState(false);

  // Holiday dialog
  const [holidayDialogOpen, setHolidayDialogOpen] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState<HolidayRow | null>(null);
  const [holidayForm, setHolidayForm] = useState<HolidayForm>({ name: "", nameMy: "", date: todayStr, isActive: true });
  const [holidaySaving, setHolidaySaving] = useState(false);

  // Delete targets
  const [deleteShiftTarget, setDeleteShiftTarget] = useState<ShiftRow | null>(null);
  const [deleteHolidayTarget, setDeleteHolidayTarget] = useState<HolidayRow | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AssignmentRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Initial load — setState only inside fetch callbacks
  useEffect(() => {
    fetch("/api/shifts")
      .then((r) => r.json())
      .then((data: { shifts?: ShiftRow[] }) => {
        if (Array.isArray(data.shifts)) setShifts(data.shifts);
      })
      .catch(() => {})
      .finally(() => setShiftLoading(false));

    fetch("/api/holidays")
      .then((r) => r.json())
      .then((data: { holidays?: HolidayRow[] }) => {
        if (Array.isArray(data.holidays)) setHolidays(data.holidays);
      })
      .catch(() => {})
      .finally(() => setHolidayLoading(false));
  }, []);

  // Assignments follow the selected Yangon date; guard against out-of-order responses
  useEffect(() => {
    let cancelled = false;
    setAssignmentsLoading(true);
    fetch(`/api/shifts/assignments?date=${encodeURIComponent(dateStr)}`)
      .then((r) => r.json())
      .then((data: { assignments?: AssignmentRow[] }) => {
        if (cancelled) return;
        if (Array.isArray(data.assignments)) setAssignments(data.assignments);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAssignmentsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dateStr]);

  function reloadShifts() {
    fetch("/api/shifts")
      .then((r) => r.json())
      .then((data: { shifts?: ShiftRow[] }) => {
        if (Array.isArray(data.shifts)) setShifts(data.shifts);
      })
      .catch(() => {});
  }

  function reloadHolidays() {
    fetch("/api/holidays")
      .then((r) => r.json())
      .then((data: { holidays?: HolidayRow[] }) => {
        if (Array.isArray(data.holidays)) setHolidays(data.holidays);
      })
      .catch(() => {});
  }

  // ── Derived stats ──
  const upcomingHolidays = useMemo(
    () => holidays.filter((h) => ymdOf(h.date) >= todayStr),
    [holidays, todayStr]
  );
  const activeShifts = useMemo(() => shifts.filter((s) => s.isActive), [shifts]);

  // ── Shift dialog + save ──
  function openShiftDialog(shift?: ShiftRow) {
    setEditingShift(shift ?? null);
    setShiftForm(
      shift
        ? {
            name: shift.name,
            nameMy: shift.nameMy ?? "",
            startTime: shift.startTime,
            endTime: shift.endTime,
            breakMinutes: String(shift.breakMinutes),
            graceMinutes: String(shift.graceMinutes),
            color: shift.color,
            isActive: shift.isActive,
          }
        : { ...EMPTY_SHIFT_FORM }
    );
    setShiftDialogOpen(true);
  }

  async function saveShift() {
    const name = shiftForm.name.trim();
    if (name.length < 2) {
      toast({ title: t("shifts.shiftName"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!shiftForm.startTime || !shiftForm.endTime) {
      toast({ title: t("common.error"), description: t("common.required"), variant: "destructive" });
      return;
    }
    const breakMinutes = Math.max(0, Math.floor(Number(shiftForm.breakMinutes) || 0));
    const graceMinutes = Math.max(0, Math.floor(Number(shiftForm.graceMinutes) || 0));

    setShiftSaving(true);
    try {
      const payload = {
        name,
        nameMy: shiftForm.nameMy.trim() || null,
        startTime: shiftForm.startTime,
        endTime: shiftForm.endTime,
        breakMinutes,
        graceMinutes,
        color: shiftForm.color,
        isActive: shiftForm.isActive,
      };
      const res = await fetch(editingShift ? `/api/shifts/${editingShift.id}` : "/api/shifts", {
        method: editingShift ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: editingShift ? t("common.updated") : t("common.created"), description: name });
      setShiftDialogOpen(false);
      reloadShifts();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setShiftSaving(false);
    }
  }

  async function toggleShift(shift: ShiftRow, isActive: boolean) {
    setTogglingShiftId(shift.id);
    try {
      const res = await fetch(`/api/shifts/${shift.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      setShifts((prev) => prev.map((s) => (s.id === shift.id ? { ...s, isActive } : s)));
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setTogglingShiftId(null);
    }
  }

  // ── Assign dialog + save ──
  function openAssignDialog() {
    setAssignForm({ employeeId: "", shiftId: "", date: dateStr });
    setAssignOpen(true);
    if (liteEmployees.length === 0) {
      setLiteLoading(true);
      fetch("/api/employees-lite")
        .then((r) => r.json())
        .then((data: { employees?: LiteEmployee[] }) => {
          if (Array.isArray(data.employees)) setLiteEmployees(data.employees);
        })
        .catch(() => {})
        .finally(() => setLiteLoading(false));
    }
  }

  async function saveAssignment() {
    if (!assignForm.employeeId) {
      toast({ title: t("common.selectEmployee"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!assignForm.shiftId) {
      toast({ title: t("shifts.selectShift"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!assignForm.date) {
      toast({ title: t("common.date"), description: t("common.required"), variant: "destructive" });
      return;
    }

    setAssignSaving(true);
    try {
      const res = await fetch("/api/shifts/assignments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: assignForm.employeeId,
          shiftId: assignForm.shiftId,
          date: assignForm.date,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.created"), description: formatYmd(assignForm.date) });
      setAssignOpen(false);
      if (assignForm.date !== dateStr) setDateStr(assignForm.date);
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setAssignSaving(false);
    }
  }

  // ── Holiday dialog + save ──
  function openHolidayDialog(holiday?: HolidayRow) {
    setEditingHoliday(holiday ?? null);
    setHolidayForm(
      holiday
        ? { name: holiday.name, nameMy: holiday.nameMy ?? "", date: ymdOf(holiday.date), isActive: holiday.isActive }
        : { name: "", nameMy: "", date: todayStr, isActive: true }
    );
    setHolidayDialogOpen(true);
  }

  async function saveHoliday() {
    const name = holidayForm.name.trim();
    if (name.length < 2) {
      toast({ title: t("shifts.holidayName"), description: t("common.required"), variant: "destructive" });
      return;
    }
    if (!holidayForm.date) {
      toast({ title: t("common.date"), description: t("common.required"), variant: "destructive" });
      return;
    }

    setHolidaySaving(true);
    try {
      const payload = {
        name,
        nameMy: holidayForm.nameMy.trim() || null,
        date: holidayForm.date,
        isActive: holidayForm.isActive,
      };
      const res = await fetch(editingHoliday ? `/api/holidays/${editingHoliday.id}` : "/api/holidays", {
        method: editingHoliday ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: editingHoliday ? t("common.updated") : t("common.created"), description: `${name} · ${formatYmd(holidayForm.date)}` });
      setHolidayDialogOpen(false);
      reloadHolidays();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setHolidaySaving(false);
    }
  }

  async function toggleHoliday(holiday: HolidayRow, isActive: boolean) {
    setTogglingHolidayId(holiday.id);
    try {
      const res = await fetch(`/api/holidays/${holiday.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      setHolidays((prev) => prev.map((h) => (h.id === holiday.id ? { ...h, isActive } : h)));
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setTogglingHolidayId(null);
    }
  }

  // ── Deletes / removal ──
  async function confirmDeleteShift() {
    if (!deleteShiftTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/shifts/${deleteShiftTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteShiftTarget.name });
      setDeleteShiftTarget(null);
      reloadShifts();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteHoliday() {
    if (!deleteHolidayTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/holidays/${deleteHolidayTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted"), description: deleteHolidayTarget.name });
      setDeleteHolidayTarget(null);
      reloadHolidays();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  async function confirmRemoveAssignment() {
    if (!removeTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/shifts/assignments/${removeTarget.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error ?? undefined, variant: "destructive" });
        return;
      }
      toast({ title: t("common.deleted") });
      setRemoveTarget(null);
      // Refetch the visible date's list and shift counters
      fetch(`/api/shifts/assignments?date=${encodeURIComponent(dateStr)}`)
        .then((r) => r.json())
        .then((payload: { assignments?: AssignmentRow[] }) => {
          if (Array.isArray(payload.assignments)) setAssignments(payload.assignments);
        })
        .catch(() => {});
      reloadShifts();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setDeleting(false);
    }
  }

  const actionBtn =
    "h-8 w-8 text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:text-foreground";

  const activeShiftOptions = activeShifts;

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-4">
        {/* ── Stats ── */}
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard
            icon={Clock}
            label={<T k="shifts.statTotalShifts" />}
            value={shiftLoading ? "…" : shifts.length}
          />
          <StatCard
            icon={CalendarClock}
            label={<T k="shifts.statActiveShifts" />}
            value={shiftLoading ? "…" : activeShifts.length}
          />
          <StatCard
            icon={UserPlus}
            label={<T k="shifts.assignmentsFor" />}
            value={assignmentsLoading ? "…" : assignments.length}
            sub={formatYmd(dateStr)}
          />
          <StatCard
            icon={CalendarDays}
            label={<T k="shifts.statUpcomingHolidays" />}
            value={holidayLoading ? "…" : upcomingHolidays.length}
            sub={upcomingHolidays[0] ? formatYmd(ymdOf(upcomingHolidays[0].date)) : undefined}
          />
        </div>

        <Tabs defaultValue="shifts" className="space-y-4">
          <TabsList className="h-auto w-full flex-wrap justify-start gap-1 sm:w-auto">
            <TabsTrigger value="shifts" className="gap-1.5">
              <Clock className="h-4 w-4" aria-hidden />
              <T k="shifts.tabShifts" />
              <Badge variant="secondary" className="ml-1">{shifts.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="assignments" className="gap-1.5">
              <UserPlus className="h-4 w-4" aria-hidden />
              <T k="shifts.tabAssignments" />
              <Badge variant="secondary" className="ml-1">{assignments.length}</Badge>
            </TabsTrigger>
            <TabsTrigger value="holidays" className="gap-1.5">
              <Sun className="h-4 w-4" aria-hidden />
              <T k="shifts.tabHolidays" />
              <Badge variant="secondary" className="ml-1">{holidays.length}</Badge>
            </TabsTrigger>
          </TabsList>

          {/* ── Shifts tab ── */}
          <TabsContent value="shifts" className="space-y-4">
            <Card className="glass-card border-0 p-4 sm:p-6">
              <div className="flex items-center justify-end">
                {canManage && (
                  <Button onClick={() => openShiftDialog()}>
                    <Plus className="mr-2 h-4 w-4" aria-hidden />
                    <T k="shifts.newShift" />
                  </Button>
                )}
              </div>

              <div className="max-h-[32rem] overflow-auto rounded-lg border">
                <div className="overflow-x-auto">
                  <Table className="min-w-[720px]">
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow>
                        <TableHead><T k="common.name" /></TableHead>
                        <TableHead><T k="shifts.time" /></TableHead>
                        <TableHead className="text-center"><T k="shifts.breakMinutes" /></TableHead>
                        <TableHead className="text-center"><T k="shifts.graceMinutes" /></TableHead>
                        <TableHead className="text-center"><T k="shifts.assignmentsFor" /></TableHead>
                        <TableHead><T k="common.active" /></TableHead>
                        {canManage && <TableHead className="text-right"><T k="common.actions" /></TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shiftLoading ? (
                        <TableSkeletonRows cols={canManage ? 7 : 6} />
                      ) : shifts.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={canManage ? 7 : 6}>
                            <EmptyState
                              icon={Clock}
                              title={t("shifts.emptyShifts")}
                              hint={canManage ? t("shifts.newShift") : undefined}
                            />
                          </TableCell>
                        </TableRow>
                      ) : (
                        shifts.map((s) => (
                          <TableRow key={s.id}>
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <span
                                  aria-hidden
                                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                  style={{ backgroundColor: s.color }}
                                />
                                <div className="min-w-0">
                                  <div className={cn("truncate font-medium", isMy && "mm-text")}>
                                    {bi(s.name, s.nameMy)}
                                  </div>
                                  {s.nameMy && !isMy && (
                                    <div className="text-xs text-muted-foreground">
                                      <MmText>{s.nameMy}</MmText>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap font-mono text-sm tabular-nums">
                              {s.startTime} – {s.endTime}
                            </TableCell>
                            <TableCell className="text-center tabular-nums">{s.breakMinutes}</TableCell>
                            <TableCell className="text-center tabular-nums">{s.graceMinutes}</TableCell>
                            <TableCell className="text-center">
                              <Badge variant="secondary">{s._count.assignments}</Badge>
                            </TableCell>
                            <TableCell>
                              <Switch
                                checked={s.isActive}
                                disabled={!canManage || togglingShiftId === s.id}
                                onCheckedChange={(v) => toggleShift(s, v)}
                                aria-label={`${s.name}: ${s.isActive ? t("common.active") : t("common.inactive")}`}
                              />
                            </TableCell>
                            {canManage && (
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className={actionBtn}
                                    aria-label={`${t("common.edit")}: ${s.name}`}
                                    title={t("common.edit")}
                                    onClick={() => openShiftDialog(s)}
                                  >
                                    <Pencil className="h-4 w-4" />
                                  </Button>
                                  {s._count.assignments > 0 ? (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="inline-flex">
                                          <Button
                                            variant="ghost"
                                            size="icon"
                                            className={cn(actionBtn, "cursor-not-allowed opacity-40")}
                                            disabled
                                            aria-label={t("shifts.deleteShiftWarn")}
                                          >
                                            <Trash2 className="h-4 w-4" />
                                          </Button>
                                        </span>
                                      </TooltipTrigger>
                                      <TooltipContent className="max-w-56">
                                        <T k="shifts.deleteShiftWarn" />
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className={actionBtn}
                                      aria-label={`${t("common.delete")}: ${s.name}`}
                                      title={t("common.delete")}
                                      onClick={() => setDeleteShiftTarget(s)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  )}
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
            </Card>
          </TabsContent>

          {/* ── Assignments tab ── */}
          <TabsContent value="assignments" className="space-y-4">
            <Card className="glass-card border-0 p-4 sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="space-y-1.5 sm:w-48">
                  <Label htmlFor="assignment-date"><T k="common.date" /></Label>
                  <Input
                    id="assignment-date"
                    type="date"
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value || todayStr)}
                  />
                </div>
                {canManage && (
                  <Button onClick={openAssignDialog} className="w-full sm:ml-auto sm:w-auto">
                    <UserPlus className="mr-2 h-4 w-4" aria-hidden />
                    <T k="shifts.assignShift" />
                  </Button>
                )}
              </div>

              <p className="text-sm text-muted-foreground">
                <T k="shifts.assignmentsFor" /> · {formatYmd(dateStr)}
              </p>

              <div className="space-y-2">
                {assignmentsLoading ? (
                  <>
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </>
                ) : assignments.length === 0 ? (
                  <EmptyState icon={CalendarClock} title={t("shifts.emptyAssignments")} />
                ) : (
                  assignments.map((a) => {
                    const employeeName = `${a.employee.firstName} ${a.employee.lastName}`.trim();
                    return (
                      <div
                        key={a.id}
                        className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <div className={cn("truncate text-sm font-medium", isMy && "mm-text")}>
                            {bi(employeeName, a.employee.fullNameMy)}
                          </div>
                          <div className="text-xs text-muted-foreground">{a.employee.employeeNo}</div>
                        </div>
                        <div className="flex items-center gap-2 sm:ml-auto">
                          <Badge variant="outline" className="min-w-0 gap-1.5 py-1">
                            <span
                              aria-hidden
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: a.shift.color }}
                            />
                            <span className={cn("truncate", isMy && "mm-text")}>
                              {bi(a.shift.name, a.shift.nameMy)}
                            </span>
                            <span className="hidden shrink-0 font-mono text-xs tabular-nums text-muted-foreground sm:inline">
                              {a.shift.startTime}–{a.shift.endTime}
                            </span>
                          </Badge>
                          {canManage && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className={cn(actionBtn, "shrink-0")}
                              aria-label={`${t("shifts.removeAssignment")}: ${employeeName}`}
                              title={t("shifts.removeAssignment")}
                              onClick={() => setRemoveTarget(a)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </TabsContent>

          {/* ── Holidays tab ── */}
          <TabsContent value="holidays" className="space-y-4">
            <Card className="glass-card border-0 p-4 sm:p-6">
              <div className="flex items-center justify-end">
                {canManage && (
                  <Button onClick={() => openHolidayDialog()}>
                    <Plus className="mr-2 h-4 w-4" aria-hidden />
                    <T k="shifts.newHoliday" />
                  </Button>
                )}
              </div>

              <div className="max-h-[32rem] overflow-auto rounded-lg border">
                <div className="overflow-x-auto">
                  <Table className="min-w-[620px]">
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow>
                        <TableHead><T k="common.date" /></TableHead>
                        <TableHead><T k="common.name" /></TableHead>
                        <TableHead><T k="common.active" /></TableHead>
                        {canManage && <TableHead className="text-right"><T k="common.actions" /></TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {holidayLoading ? (
                        <TableSkeletonRows cols={canManage ? 4 : 3} />
                      ) : holidays.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={canManage ? 4 : 3}>
                            <EmptyState
                              icon={Sun}
                              title={t("shifts.emptyHolidays")}
                              hint={canManage ? t("shifts.newHoliday") : undefined}
                            />
                          </TableCell>
                        </TableRow>
                      ) : (
                        holidays.map((h) => {
                          const upcoming = ymdOf(h.date) >= todayStr;
                          return (
                            <TableRow key={h.id} className={cn(upcoming && "bg-primary/[0.04]")}>
                              <TableCell className="whitespace-nowrap">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="tabular-nums">{formatYmd(ymdOf(h.date))}</span>
                                  {upcoming && (
                                    <Badge variant="secondary"><T k="shifts.upcoming" /></Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className={cn("font-medium", isMy && "mm-text")}>{bi(h.name, h.nameMy)}</div>
                                {h.nameMy && !isMy && (
                                  <div className="text-xs text-muted-foreground">
                                    <MmText>{h.nameMy}</MmText>
                                  </div>
                                )}
                              </TableCell>
                              <TableCell>
                                <Switch
                                  checked={h.isActive}
                                  disabled={!canManage || togglingHolidayId === h.id}
                                  onCheckedChange={(v) => toggleHoliday(h, v)}
                                  aria-label={`${h.name}: ${h.isActive ? t("common.active") : t("common.inactive")}`}
                                />
                              </TableCell>
                              {canManage && (
                                <TableCell className="text-right">
                                  <div className="flex justify-end gap-1">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className={actionBtn}
                                      aria-label={`${t("common.edit")}: ${h.name}`}
                                      title={t("common.edit")}
                                      onClick={() => openHolidayDialog(h)}
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className={actionBtn}
                                      aria-label={`${t("common.delete")}: ${h.name}`}
                                      title={t("common.delete")}
                                      onClick={() => setDeleteHolidayTarget(h)}
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </Button>
                                  </div>
                                </TableCell>
                              )}
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </Card>
          </TabsContent>
        </Tabs>

        {/* ── Shift create/edit dialog ── */}
        <Dialog open={shiftDialogOpen} onOpenChange={setShiftDialogOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingShift ? t("shifts.editShift") : t("shifts.newShift")}</DialogTitle>
              <DialogDescription>{t("shifts.shiftDialogHint")}</DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-2">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="shift-name"><T k="shifts.shiftName" /> *</Label>
                  <Input
                    id="shift-name"
                    value={shiftForm.name}
                    onChange={(e) => setShiftForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="Morning Shift"
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="shift-name-my"><T k="shifts.shiftNameMy" /></Label>
                  <Input
                    id="shift-name-my"
                    value={shiftForm.nameMy}
                    onChange={(e) => setShiftForm((f) => ({ ...f, nameMy: e.target.value }))}
                    className={cn(isMy && "mm-text")}
                    autoComplete="off"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="shift-start"><T k="shifts.startTime" /> *</Label>
                  <Input
                    id="shift-start"
                    type="time"
                    value={shiftForm.startTime}
                    onChange={(e) => setShiftForm((f) => ({ ...f, startTime: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="shift-end"><T k="shifts.endTime" /> *</Label>
                  <Input
                    id="shift-end"
                    type="time"
                    value={shiftForm.endTime}
                    onChange={(e) => setShiftForm((f) => ({ ...f, endTime: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="shift-break"><T k="shifts.breakMinutes" /></Label>
                  <Input
                    id="shift-break"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={shiftForm.breakMinutes}
                    onChange={(e) => setShiftForm((f) => ({ ...f, breakMinutes: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="shift-grace"><T k="shifts.graceMinutes" /></Label>
                  <Input
                    id="shift-grace"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={shiftForm.graceMinutes}
                    onChange={(e) => setShiftForm((f) => ({ ...f, graceMinutes: e.target.value }))}
                  />
                </div>
              </div>

              <div className="grid items-end gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="shift-color"><T k="shifts.color" /></Label>
                  <Input
                    id="shift-color"
                    type="color"
                    value={shiftForm.color}
                    onChange={(e) => setShiftForm((f) => ({ ...f, color: e.target.value }))}
                    className="h-10 w-16 cursor-pointer p-1"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                  <Label htmlFor="shift-active" className="text-sm font-normal">
                    <T k="common.active" />
                  </Label>
                  <Switch
                    id="shift-active"
                    checked={shiftForm.isActive}
                    onCheckedChange={(v) => setShiftForm((f) => ({ ...f, isActive: v }))}
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setShiftDialogOpen(false)}>
                <T k="common.cancel" />
              </Button>
              <Button onClick={saveShift} disabled={shiftSaving}>
                {shiftSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                {editingShift ? <T k="common.saveChanges" /> : <T k="common.create" />}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Assign shift dialog ── */}
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{t("shifts.assignShift")}</DialogTitle>
              <DialogDescription>{t("shifts.assignDialogHint")}</DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="assign-employee"><T k="common.employee" /> *</Label>
                <Select
                  value={assignForm.employeeId || undefined}
                  onValueChange={(v) => setAssignForm((f) => ({ ...f, employeeId: v }))}
                >
                  <SelectTrigger id="assign-employee" className="w-full">
                    <SelectValue placeholder={t("common.selectEmployee")} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {liteLoading ? (
                      <div className="flex items-center justify-center px-3 py-6">
                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
                      </div>
                    ) : (
                      liteEmployees.map((e) => (
                        <SelectItem key={e.id} value={e.id}>
                          {e.employeeNo} · {e.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-shift"><T k="shifts.shift" /> *</Label>
                <Select
                  value={assignForm.shiftId || undefined}
                  onValueChange={(v) => setAssignForm((f) => ({ ...f, shiftId: v }))}
                >
                  <SelectTrigger id="assign-shift" className="w-full">
                    <SelectValue placeholder={t("shifts.selectShift")} />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {activeShiftOptions.length === 0 ? (
                      <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                        {t("shifts.noActiveShifts")}
                      </div>
                    ) : (
                      activeShiftOptions.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.startTime}–{s.endTime} · {s.name}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-date"><T k="common.date" /> *</Label>
                <Input
                  id="assign-date"
                  type="date"
                  value={assignForm.date}
                  onChange={(e) => setAssignForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setAssignOpen(false)}>
                <T k="common.cancel" />
              </Button>
              <Button onClick={saveAssignment} disabled={assignSaving || activeShiftOptions.length === 0}>
                {assignSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <T k="common.create" />
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Holiday create/edit dialog ── */}
        <Dialog open={holidayDialogOpen} onOpenChange={setHolidayDialogOpen}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
            <DialogHeader>
              <DialogTitle>{editingHoliday ? t("shifts.editHoliday") : t("shifts.newHoliday")}</DialogTitle>
              <DialogDescription>{t("shifts.holidayDialogHint")}</DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-2">
              <div className="space-y-1.5">
                <Label htmlFor="holiday-name"><T k="shifts.holidayName" /> *</Label>
                <Input
                  id="holiday-name"
                  value={holidayForm.name}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Thingyan"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="holiday-name-my"><T k="shifts.holidayNameMy" /></Label>
                <Input
                  id="holiday-name-my"
                  value={holidayForm.nameMy}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, nameMy: e.target.value }))}
                  className={cn(isMy && "mm-text")}
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="holiday-date"><T k="common.date" /> *</Label>
                <Input
                  id="holiday-date"
                  type="date"
                  value={holidayForm.date}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                <Label htmlFor="holiday-active" className="text-sm font-normal">
                  <T k="common.active" />
                </Label>
                <Switch
                  id="holiday-active"
                  checked={holidayForm.isActive}
                  onCheckedChange={(v) => setHolidayForm((f) => ({ ...f, isActive: v }))}
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setHolidayDialogOpen(false)}>
                <T k="common.cancel" />
              </Button>
              <Button onClick={saveHoliday} disabled={holidaySaving}>
                {holidaySaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                {editingHoliday ? <T k="common.saveChanges" /> : <T k="common.create" />}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* ── Delete shift confirm ── */}
        <AlertDialog open={!!deleteShiftTarget} onOpenChange={(o) => !o && setDeleteShiftTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle><T k="common.deleteConfirmTitle" /></AlertDialogTitle>
              <AlertDialogDescription>
                {deleteShiftTarget && (
                  <>
                    <span className={cn("font-medium", isMy && "mm-text")}>
                      {bi(deleteShiftTarget.name, deleteShiftTarget.nameMy)}
                    </span>
                    {" — "}
                    <T k="shifts.deleteShiftWarn" />
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel><T k="common.cancel" /></AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmDeleteShift}
                disabled={deleting}
                className="bg-destructive text-white hover:bg-destructive/90"
              >
                {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <T k="common.delete" />
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Delete holiday confirm ── */}
        <AlertDialog open={!!deleteHolidayTarget} onOpenChange={(o) => !o && setDeleteHolidayTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle><T k="common.deleteConfirmTitle" /></AlertDialogTitle>
              <AlertDialogDescription>
                {deleteHolidayTarget && (
                  <>
                    <span className={cn("font-medium", isMy && "mm-text")}>
                      {bi(deleteHolidayTarget.name, deleteHolidayTarget.nameMy)}
                    </span>
                    {" — "}
                    <T k="common.deleteConfirmDesc" />
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel><T k="common.cancel" /></AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmDeleteHoliday}
                disabled={deleting}
                className="bg-destructive text-white hover:bg-destructive/90"
              >
                {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <T k="common.delete" />
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* ── Remove assignment confirm ── */}
        <AlertDialog open={!!removeTarget} onOpenChange={(o) => !o && setRemoveTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle><T k="common.deleteConfirmTitle" /></AlertDialogTitle>
              <AlertDialogDescription>
                <T k="shifts.removeConfirm" />
                {removeTarget && (
                  <>
                    {" — "}
                    <span className={cn("font-medium", isMy && "mm-text")}>
                      {bi(
                        `${removeTarget.employee.firstName} ${removeTarget.employee.lastName}`.trim(),
                        removeTarget.employee.fullNameMy
                      )}
                    </span>
                  </>
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel><T k="common.cancel" /></AlertDialogCancel>
              <AlertDialogAction
                onClick={confirmRemoveAssignment}
                disabled={deleting}
                className="bg-destructive text-white hover:bg-destructive/90"
              >
                {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                <T k="shifts.removeAssignment" />
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </TooltipProvider>
  );
}
