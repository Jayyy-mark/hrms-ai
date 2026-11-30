"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useToast } from "@/hooks/use-toast";
import { MmText } from "@/components/shared/mm-text";
import { ATTENDANCE_STATUSES } from "@/lib/constants";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  FilterX,
  Loader2,
  LogIn,
  LogOut,
  PencilLine,
  RefreshCw,
  Umbrella,
  XCircle,
} from "lucide-react";

// ─────────────────────────── types ───────────────────────────

type AttendanceRecord = {
  id: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string;
  workHours: number;
  overtimeHours: number;
  lateMinutes: number;
  note: string | null;
  isCorrected: boolean;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
    fullNameMy: string | null;
    employeeNo: string;
  } | null;
};

type EmployeeOption = { id: string; label: string };

type TodayInfo = {
  attendance?: AttendanceRecord | null;
  workStartTime?: string;
  workEndTime?: string;
  graceMinutes?: number;
};

type Summary = { present: number; late: number; absent: number; onLeave: number };

type Props = {
  canViewAll: boolean;
  canCorrect: boolean;
  hasProfile: boolean;
  sessionEmployeeId: string | null;
};

// ─────────────────────────── Yangon time helpers (client-side) ───────────────────────────

const YANGON_OFFSET_MS = 6.5 * 3600000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function yangonShifted(d: Date): Date {
  return new Date(d.getTime() + YANGON_OFFSET_MS);
}

function yangonYmd(d: Date): string {
  const y = yangonShifted(d);
  return `${y.getUTCFullYear()}-${pad2(y.getUTCMonth() + 1)}-${pad2(y.getUTCDate())}`;
}

function yangonClockText(d: Date): string {
  const y = yangonShifted(d);
  return `${pad2(y.getUTCHours())}:${pad2(y.getUTCMinutes())}:${pad2(y.getUTCSeconds())}`;
}

function fmtTime(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Yangon",
  });
}

function fmtDay(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Yangon",
  });
}

function statusVariant(status: string): "success" | "warning" | "destructive" | "outline" {
  switch (status) {
    case "PRESENT":
      return "success";
    case "LATE":
      return "warning";
    case "ABSENT":
      return "destructive";
    default:
      return "outline";
  }
}

// ─────────────────────────── component ───────────────────────────

const PAGE_SIZE = 20;

export function AttendanceClient({ canViewAll, canCorrect, hasProfile, sessionEmployeeId }: Props) {
  const { t, isMy } = useT();
  const { toast } = useToast();

  // ── filters (defaults: 1st of the Yangon month -> today) ──
  const todayYmd = yangonYmd(new Date());
  const monthStartYmd = `${todayYmd.slice(0, 7)}-01`;
  const [from, setFrom] = useState(monthStartYmd);
  const [to, setTo] = useState(todayYmd);
  const [employeeId, setEmployeeId] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);

  // ── data ──
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [todayInfo, setTodayInfo] = useState<TodayInfo | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [checking, setChecking] = useState<"in" | "out" | null>(null);

  // ── live Yangon clock (updates every second) ──
  const [clock, setClock] = useState(() => yangonClockText(new Date()));
  useEffect(() => {
    const id = setInterval(() => setClock(yangonClockText(new Date())), 1000);
    return () => clearInterval(id);
  }, []);

  // ── employee options for view-all roles (hidden gracefully if fetch fails) ──
  useEffect(() => {
    if (!canViewAll) return;
    let cancelled = false;
    fetch("/api/employees?pageSize=200")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("employees unavailable"))))
      .then((data: unknown) => {
        if (cancelled) return;
        const payload = data as {
          employees?: unknown[];
          records?: unknown[];
          items?: unknown[];
        };
        const list = (
          Array.isArray(data) ? data : (payload.employees ?? payload.records ?? payload.items ?? [])
        ) as Array<{
          id?: unknown;
          firstName?: unknown;
          lastName?: unknown;
          name?: unknown;
          employeeNo?: unknown;
        }>;
        const options = list
          .map((e) => {
            const name =
              [e.firstName, e.lastName]
                .filter((p) => typeof p === "string" && p)
                .map(String)
                .join(" ") || (typeof e.name === "string" ? e.name : "");
            const no = typeof e.employeeNo === "string" ? e.employeeNo : "";
            return { id: String(e.id ?? ""), label: no ? `${name} (${no})` : name };
          })
          .filter((o) => o.id && o.label);
        setEmployees(options);
      })
      .catch(() => {
        if (!cancelled) setEmployees([]); // employee filter simply stays hidden
      });
    return () => {
      cancelled = true;
    };
  }, [canViewAll]);

  // ── records list ──
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      from,
      to,
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (employeeId && employeeId !== "all") params.set("employeeId", employeeId);
    if (status && status !== "all") params.set("status", status);
    fetch(`/api/attendance?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { records?: AttendanceRecord[]; total?: number }) => {
        if (cancelled) return;
        setRecords(Array.isArray(data.records) ? data.records : []);
        setTotal(typeof data.total === "number" ? data.total : 0);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setRecords([]);
        setTotal(0);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [from, to, employeeId, status, page, refreshKey]);

  // ── today's own record ──
  useEffect(() => {
    if (!hasProfile) return;
    let cancelled = false;
    fetch("/api/attendance/today")
      .then((r) => r.json())
      .then((data: TodayInfo) => {
        if (!cancelled) setTodayInfo(data);
      })
      .catch(() => {
        if (!cancelled) setTodayInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hasProfile, refreshKey]);

  // ── last-30-days summary for the selected employee (or self) ──
  const summaryEmployeeId =
    employeeId && employeeId !== "all" ? employeeId : sessionEmployeeId;
  useEffect(() => {
    if (!summaryEmployeeId) return;
    let cancelled = false;
    const from30 = yangonYmd(new Date(Date.now() - 30 * 86400000));
    const params = new URLSearchParams({
      from: from30,
      to: todayYmd,
      employeeId: summaryEmployeeId,
      page: "1",
      pageSize: "100",
    });
    fetch(`/api/attendance?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { records?: AttendanceRecord[] }) => {
        if (cancelled) return;
        const recs = Array.isArray(data.records) ? data.records : [];
        setSummary({
          present: recs.filter((r) => r.status === "PRESENT").length,
          late: recs.filter((r) => r.status === "LATE").length,
          absent: recs.filter((r) => r.status === "ABSENT").length,
          onLeave: recs.filter((r) => r.status === "ON_LEAVE").length,
        });
      })
      .catch(() => {
        /* summary is best-effort */
      });
    return () => {
      cancelled = true;
    };
  }, [summaryEmployeeId, refreshKey, todayYmd]);

  // ── derived ──
  const attendance = todayInfo?.attendance ?? null;
  const checkedIn = Boolean(attendance?.checkIn);
  const checkedOut = Boolean(attendance?.checkOut);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function refresh() {
    setRefreshKey((k) => k + 1);
    setPage(1);
  }

  function todayMessage(): string {
    if (!attendance?.checkIn) return t("attendance.notYet");
    const inPart = `${t("attendance.checkedInAt")} ${fmtTime(attendance.checkIn)}`;
    const latePart =
      attendance.lateMinutes > 0 ? ` — ${t("attendance.lateMinutes")}: ${attendance.lateMinutes}` : "";
    if (!attendance.checkOut) return `${inPart}${latePart}`;
    const outPart = `${t("attendance.checkedOutAt")} ${fmtTime(attendance.checkOut)} — ${t("attendance.workHours")}: ${(attendance.workHours ?? 0).toFixed(1)}h${
      (attendance.overtimeHours ?? 0) > 0 ? ` (+${attendance.overtimeHours.toFixed(1)}h ${t("status.OVERTIME")})` : ""
    }`;
    return `${inPart}${latePart}. ${outPart}`;
  }

  // ── check in / out ──
  async function handleCheck(kind: "in" | "out") {
    setChecking(kind);
    try {
      const res = await fetch(`/api/attendance/check-${kind}`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: t("common.error"),
          description: data.error,
          variant: "destructive",
        });
        return;
      }
      const rec = data.attendance as AttendanceRecord | undefined;
      toast({
        title: kind === "in" ? t("attendance.checkedInAt") : t("attendance.checkedOutAt"),
        description:
          kind === "in"
            ? `${t("attendance.checkedInAt")} ${fmtTime(rec?.checkIn)}`
            : `${t("attendance.checkedOutAt")} ${fmtTime(rec?.checkOut)} — ${(rec?.workHours ?? 0).toFixed(1)}h`,
      });
      refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setChecking(null);
    }
  }

  // ── correction dialog ──
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    employeeId: "",
    date: "",
    status: "PRESENT",
    checkIn: "",
    checkOut: "",
    note: "",
  });

  function openCorrect() {
    setForm({
      employeeId: employees[0]?.id ?? "",
      date: todayYmd,
      status: "PRESENT",
      checkIn: "",
      checkOut: "",
      note: "",
    });
    setDialogOpen(true);
  }

  async function submitCorrect() {
    if (!form.employeeId) {
      toast({ title: t("common.selectEmployee"), variant: "destructive" });
      return;
    }
    if (!form.date) {
      toast({ title: "Select a date", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        employeeId: form.employeeId,
        date: form.date,
        status: form.status,
      };
      if (form.checkIn) payload.checkIn = form.checkIn;
      if (form.checkOut) payload.checkOut = form.checkOut;
      if (form.note.trim()) payload.note = form.note.trim();
      const res = await fetch("/api/attendance/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({
        title: t("common.updated"),
        description: `Attendance updated for ${fmtDay(data.attendance?.date)}.`,
      });
      setDialogOpen(false);
      refresh();
    } catch {
      toast({ title: t("common.error"), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  function resetFilters() {
    setFrom(monthStartYmd);
    setTo(todayYmd);
    setEmployeeId("all");
    setStatus("all");
    setPage(1);
  }

  // ─────────────────────────── render ───────────────────────────

  return (
    <div className="space-y-6">
      {/* ── Today card ── */}
      <section className="glass-card border-0 rounded-xl p-6" aria-label="Today's attendance">
        <div className="grid gap-6 md:grid-cols-[auto,1fr]">
          <div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Clock className="h-4 w-4" aria-hidden />
              Yangon time (UTC+6:30)
            </div>
            <p
              className="mt-2 font-mono text-4xl font-bold tabular-nums tracking-tight sm:text-5xl"
              suppressHydrationWarning
            >
              {clock}
            </p>
            <p className="mt-1 text-sm text-muted-foreground" suppressHydrationWarning>
              {fmtDay(new Date().toISOString())}
            </p>
          </div>
          <div className="space-y-4 md:border-l md:pl-6">
            {!hasProfile && (
              <div className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">
                No employee profile linked to this account. Check-in is disabled — please contact HR.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={() => handleCheck("in")}
                disabled={!hasProfile || checkedIn || checking !== null}
                size="lg"
              >
                {checking === "in" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <LogIn className="mr-2 h-4 w-4" aria-hidden />
                )}
                {t("attendance.checkIn")}
              </Button>
              <Button
                onClick={() => handleCheck("out")}
                disabled={!hasProfile || !checkedIn || checkedOut || checking !== null}
                size="lg"
                variant="secondary"
              >
                {checking === "out" ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <LogOut className="mr-2 h-4 w-4" aria-hidden />
                )}
                {t("attendance.checkOut")}
              </Button>
              {attendance && (
                <Badge variant={statusVariant(attendance.status)} className={isMy ? "mm-text" : ""}>
                  {t(`status.${attendance.status}`)}
                </Badge>
              )}
            </div>
            {hasProfile && (
              <>
                <p className="text-sm text-muted-foreground" aria-live="polite">
                  {todayMessage()}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("attendance.workHours")}: {todayInfo?.workStartTime ?? "09:00"} –{" "}
                  {todayInfo?.workEndTime ?? "17:30"} · Grace period{" "}
                  {todayInfo?.graceMinutes ?? 15} min · 60 min break deducted on check-out
                </p>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Last 30 days summary ── */}
      {summaryEmployeeId && summary && (
        <section
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          aria-label="Last 30 days summary"
        >
          <SummaryChip icon={<CheckCircle2 className="h-4 w-4" />} label={`${t("status.PRESENT")} · 30 ${t("leave.days")}`} value={summary.present} />
          <SummaryChip icon={<AlertCircle className="h-4 w-4" />} label={`${t("status.LATE")} · 30 ${t("leave.days")}`} value={summary.late} />
          <SummaryChip icon={<XCircle className="h-4 w-4" />} label={`${t("status.ABSENT")} · 30 ${t("leave.days")}`} value={summary.absent} />
          <SummaryChip icon={<Umbrella className="h-4 w-4" />} label={`${t("status.ON_LEAVE")} · 30 ${t("leave.days")}`} value={summary.onLeave} />
        </section>
      )}

      {/* ── Records ── */}
      <section className="glass-card border-0 rounded-xl p-4 space-y-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <CalendarDays className="h-4 w-4" aria-hidden />
            {t("attendance.history")}
          </h2>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={refresh}
              className={isMy ? "mm-text" : ""}
            >
              <RefreshCw className="mr-2 h-4 w-4" aria-hidden />
              {t("common.refresh")}
            </Button>
            {canCorrect && (
              <Button size="sm" onClick={openCorrect}>
                <PencilLine className="mr-2 h-4 w-4" aria-hidden />
                {t("attendance.correct")}
              </Button>
            )}
          </div>
        </div>

        {/* Filter toolbar */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="att-from">{t("common.from")}</Label>
            <Input
              id="att-from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="att-to">{t("common.to")}</Label>
            <Input
              id="att-to"
              type="date"
              value={to}
              min={from}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {canViewAll && employees.length > 0 && (
            <div className="space-y-1.5">
              <Label>{t("common.employee")}</Label>
              <Select
                value={employeeId}
                onValueChange={(v) => {
                  setEmployeeId(v);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by employee">
                  <SelectValue placeholder={t("common.all")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("common.all")}</SelectItem>
                  {employees.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>{t("common.status")}</Label>
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by status">
                <SelectValue placeholder={t("common.allStatuses")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("common.allStatuses")}</SelectItem>
                {ATTENDANCE_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {t(`status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Table */}
        <div className="max-h-96 overflow-y-auto overflow-x-auto rounded-lg border [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-muted-foreground/30 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar]:w-2">
          {loading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1 py-12 text-center">
              <p className="text-sm font-medium">{t("common.noResults")}</p>
              <p className="text-xs text-muted-foreground">
                Try adjusting the date range or filters.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("attendance.date")}</TableHead>
                  {canViewAll && <TableHead>{t("common.employee")}</TableHead>}
                  <TableHead>{t("attendance.checkIn")}</TableHead>
                  <TableHead>{t("attendance.checkOut")}</TableHead>
                  <TableHead>{t("common.status")}</TableHead>
                  <TableHead className="text-right">{t("attendance.workHours")}</TableHead>
                  <TableHead className="text-right">{t("attendance.overtime")}</TableHead>
                  <TableHead className="text-right">{t("attendance.lateMinutes")}</TableHead>
                  <TableHead>{t("common.note")}</TableHead>
                  <TableHead className="w-8">
                    <span className="sr-only">Corrected</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{fmtDay(r.date)}</TableCell>
                    {canViewAll && (
                      <TableCell>
                        <div className="whitespace-nowrap font-medium">
                          {r.employee
                            ? `${r.employee.firstName} ${r.employee.lastName}`.trim() || "—"
                            : "—"}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          {r.employee?.fullNameMy ? <MmText>{r.employee.fullNameMy}</MmText> : null}
                          {r.employee?.employeeNo ? <span>{r.employee.employeeNo}</span> : null}
                        </div>
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap">{fmtTime(r.checkIn)}</TableCell>
                    <TableCell className="whitespace-nowrap">{fmtTime(r.checkOut)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(r.status)} className={isMy ? "mm-text" : ""}>
                        {t(`status.${r.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {(r.workHours ?? 0).toFixed(1)}h
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {(r.overtimeHours ?? 0).toFixed(1)}h
                    </TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${
                        r.lateMinutes > 0 ? "font-medium text-red-600 dark:text-red-400" : ""
                      }`}
                    >
                      {r.lateMinutes > 0 ? `${r.lateMinutes} min` : "—"}
                    </TableCell>
                    <TableCell className="max-w-[180px]">
                      {r.note ? (
                        <span className="line-clamp-1 text-muted-foreground">{r.note}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {r.isCorrected && (
                        <PencilLine
                          className="h-3.5 w-3.5 text-muted-foreground"
                          aria-label="Corrected record"
                        />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {total} record{total === 1 ? "" : "s"} ·{" "}
            {t("common.pageOf")
              .replace("{page}", String(page))
              .replace("{pages}", String(totalPages))}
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
      </section>

      {/* ── Correct record dialog ── */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("attendance.correctTitle")}</DialogTitle>
            <DialogDescription>
              Manually create or fix an attendance record. The change is flagged as corrected and
              written to the audit log. Times are Yangon time (UTC+6:30).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("common.employee")}</Label>
              <Select
                value={form.employeeId}
                onValueChange={(v) => setForm((f) => ({ ...f, employeeId: v }))}
              >
                <SelectTrigger aria-label="Correct record for employee">
                  <SelectValue placeholder={t("common.selectEmployee")} />
                </SelectTrigger>
                <SelectContent>
                  {employees.length === 0 ? (
                    <div className="px-3 py-2 text-sm text-muted-foreground">
                      No employees loaded
                    </div>
                  ) : (
                    employees.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.label}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="att-correct-date">{t("attendance.date")}</Label>
                <Input
                  id="att-correct-date"
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{t("common.status")}</Label>
                <Select
                  value={form.status}
                  onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}
                >
                  <SelectTrigger aria-label="Correct record status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ATTENDANCE_STATUSES.map((s) => (
                      <SelectItem key={s} value={s}>
                        {t(`status.${s}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="att-correct-in">{t("attendance.checkIn")} ({t("common.optional")})</Label>
                <Input
                  id="att-correct-in"
                  type="time"
                  value={form.checkIn}
                  onChange={(e) => setForm((f) => ({ ...f, checkIn: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="att-correct-out">{t("attendance.checkOut")} ({t("common.optional")})</Label>
                <Input
                  id="att-correct-out"
                  type="time"
                  value={form.checkOut}
                  onChange={(e) => setForm((f) => ({ ...f, checkOut: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="att-correct-note">{t("common.note")}</Label>
              <Textarea
                id="att-correct-note"
                rows={2}
                placeholder={t("common.reason")}
                value={form.note}
                onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              {t("common.cancel")}
            </Button>
            <Button onClick={submitCorrect} disabled={saving || !form.employeeId || !form.date}>
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <PencilLine className="mr-2 h-4 w-4" aria-hidden />
              )}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─────────────────────────── small pieces ───────────────────────────

function SummaryChip({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <div className="glass-card flex items-center gap-3 rounded-xl border-0 p-4">
      <div className="rounded-lg bg-muted p-2 text-foreground">{icon}</div>
      <div>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
