"use client";

// Audit Logs — filterable, paginated activity trail (SUPER_ADMIN / ADMIN only).
import { useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MmText } from "@/components/shared/mm-text";
import { useT } from "@/lib/i18n";
import { formatDateTime } from "@/lib/constants";
import { ChevronLeft, ChevronRight, FilterX, Search } from "lucide-react";

const PAGE_SIZE = 20;

// Known entities + the rest of the active modules; kept client-side so the
// filter works without an extra round-trip.
const ENTITY_OPTIONS = [
  "Employee",
  "Department",
  "LeaveRequest",
  "Attendance",
  "Payroll",
  "Candidate",
  "Asset",
  "Training",
  "Announcement",
  "User",
  "Setting",
] as const;

const ACTION_OPTIONS = ["CREATE", "UPDATE", "DELETE", "LOGIN", "LOGOUT", "APPROVE"] as const;

type AuditLogRow = {
  id: string;
  userName: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  detail: string | null;
  ip: string | null;
  createdAt: string;
};

type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

function actionVariant(action: string): BadgeVariant {
  switch (action) {
    case "CREATE":
      return "default";
    case "UPDATE":
    case "APPROVE":
      return "secondary";
    case "DELETE":
      return "destructive";
    default:
      return "outline";
  }
}

export function AuditLogsClient() {
  const { t } = useT();

  const [q, setQ] = useState("");
  const [qApplied, setQApplied] = useState("");
  const [entity, setEntity] = useState("all");
  const [action, setAction] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  /** Every filter/pagination change goes through here: it flips on the loading
   *  skeleton immediately (event handlers may setState freely) and the fetch
   *  effect below then only updates state from the response. */
  const markRefresh = () => setLoading(true);

  // Debounce the user-name search box (typed in the handler below).
  useEffect(() => {
    const id = setTimeout(() => setQApplied(q), 350);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (qApplied.trim()) params.set("q", qApplied.trim());
    if (entity !== "all") params.set("entity", entity);
    if (action !== "all") params.set("action", action);
    if (from) params.set("from", from);
    if (to) params.set("to", to);

    fetch(`/api/audit-logs?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<{ logs: AuditLogRow[]; total: number; pageSize: number }>;
      })
      .then((data) => {
        setLogs(data.logs ?? []);
        setTotal(data.total ?? 0);
        setPageSize(data.pageSize ?? PAGE_SIZE);
        setFailed(false);
        setLoading(false);
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setFailed(true);
        setLoading(false);
      });

    return () => controller.abort();
  }, [page, qApplied, entity, action, from, to]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(total / pageSize)), [total, pageSize]);

  const hasFilters = qApplied.trim() !== "" || entity !== "all" || action !== "all" || from !== "" || to !== "";

  const clearFilters = () => {
    markRefresh();
    setQ("");
    setQApplied("");
    setEntity("all");
    setAction("all");
    setFrom("");
    setTo("");
    setPage(1);
  };

  /** Filter setter that also resets pagination and shows the skeleton. */
  const changeFilter = <T,>(setter: (v: T) => void) => (value: T) => {
    markRefresh();
    setter(value);
    setPage(1);
  };

  const mmBody = (text: string | null) =>
    text ? <MmText>{text}</MmText> : <span className="text-muted-foreground">-</span>;

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2" role="search" aria-label={t("audit.title")}>
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={q}
            onChange={(e) => {
              markRefresh();
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder={t("audit.filterUser")}
            aria-label={t("audit.filterUser")}
            className="h-11 pl-9"
          />
        </div>

        <Select value={entity} onValueChange={changeFilter(setEntity)}>
          <SelectTrigger className="h-11 w-[170px]" aria-label={t("audit.entity")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("audit.allEntities")}</SelectItem>
            {ENTITY_OPTIONS.map((e) => (
              <SelectItem key={e} value={e}>
                {e}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={action} onValueChange={changeFilter(setAction)}>
          <SelectTrigger className="h-11 w-[150px]" aria-label={t("audit.action")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("audit.allActions")}</SelectItem>
            {ACTION_OPTIONS.map((a) => (
              <SelectItem key={a} value={a}>
                {a}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          value={from}
          onChange={(e) => changeFilter(setFrom)(e.target.value)}
          aria-label={t("audit.dateFrom")}
          className="h-11 w-[150px]"
        />
        <Input
          type="date"
          value={to}
          onChange={(e) => changeFilter(setTo)(e.target.value)}
          aria-label={t("audit.dateTo")}
          className="h-11 w-[150px]"
        />

        {hasFilters ? (
          <Button variant="ghost" onClick={clearFilters} className="h-11 gap-2 px-3">
            <FilterX className="h-4 w-4" aria-hidden="true" />
            <span className="mm-text">{t("audit.clearFilters")}</span>
          </Button>
        ) : null}
      </div>

      {/* Table */}
      <Card className="glass-card border-0">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table className="min-w-[720px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[150px] pl-4">{t("audit.time")}</TableHead>
                  <TableHead className="w-[140px]">{t("audit.user")}</TableHead>
                  <TableHead className="w-[90px]">{t("audit.action")}</TableHead>
                  <TableHead className="w-[110px]">{t("audit.entity")}</TableHead>
                  <TableHead className="min-w-[220px]">{t("audit.detail")}</TableHead>
                  <TableHead className="w-[110px] pr-4">{t("audit.ip")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={`sk-${i}`}>
                      <TableCell colSpan={6} className="pl-4 pr-4">
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                ) : failed ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      {t("common.error")}
                    </TableCell>
                  </TableRow>
                ) : logs.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                      <span className="mm-text">{t("audit.empty")}</span>
                    </TableCell>
                  </TableRow>
                ) : (
                  logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap pl-4 text-xs text-muted-foreground">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate text-sm font-medium" title={log.userName ?? undefined}>
                        {mmBody(log.userName)}
                      </TableCell>
                      <TableCell>
                        <Badge variant={actionVariant(log.action)} className="max-w-full truncate text-[11px]">
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{log.entity}</TableCell>
                      <TableCell className="max-w-[280px] text-sm text-muted-foreground">
                        <p className="line-clamp-2 break-words" title={log.detail ?? undefined}>
                          {log.detail ?? "-"}
                        </p>
                      </TableCell>
                      <TableCell className="pr-4 font-mono text-xs text-muted-foreground">
                        {log.ip ?? "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {total} {t("audit.totalEntries")}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-11 gap-1 px-3"
                onClick={() => {
                  markRefresh();
                  setPage((p) => Math.max(1, p - 1));
                }}
                disabled={loading || page <= 1}
                aria-label={t("audit.prev")}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span className="mm-text">{t("audit.prev")}</span>
              </Button>
              <span className="min-w-[90px] text-center text-xs text-muted-foreground" aria-live="polite">
                {t("audit.page")} {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                className="h-11 gap-1 px-3"
                onClick={() => {
                  markRefresh();
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                disabled={loading || page >= totalPages}
                aria-label={t("audit.next")}
              >
                <span className="mm-text">{t("audit.next")}</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
