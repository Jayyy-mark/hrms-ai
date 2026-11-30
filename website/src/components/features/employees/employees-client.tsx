"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UsersRound,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  EmployeeFormDialog,
  type EmployeeFormEmployee,
} from "@/components/features/employees/employee-form-dialog";
import { MmText } from "@/components/shared/mm-text";
import { T, useT } from "@/lib/i18n";
import { EMPLOYEE_STATUSES, formatMoney } from "@/lib/constants";
import { cn } from "@/lib/utils";

type EmployeeRow = EmployeeFormEmployee & {
  department: { id: string; name: string } | null;
  position: { id: string; title: string } | null;
  manager: { id: string; firstName: string; lastName: string } | null;
};

type DeptLite = { id: string; name: string };

type EmployeeStats = {
  total: number;
  active: number;
  probation: number;
  departments: number;
};

function statusVariant(
  status: string
): "success" | "outline" | "destructive" {
  if (status === "ACTIVE") return "success";
  if (status === "DECEASED" || status === "SUSPENDED") return "destructive";
  return "outline";
}

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function StatCard({
  icon: Icon,
  label,
  value,
  variant = "primary",
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number | string;
  variant?: "primary" | "emerald" | "amber" | "blue";
}) {
  const colorMap = {
    primary: "bg-primary/10 text-primary",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    blue: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  };

  return (
    <div className="glass-card flex items-center gap-3.5 rounded-xl p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", colorMap[variant])}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums">{value}</p>
      </div>
    </div>
  );
}

function StatusBadge({
  status,
  label,
  isMy,
}: {
  status: string;
  label: string;
  isMy: boolean;
}) {
  const dotColor =
    status === "ACTIVE"
      ? "bg-emerald-500"
      : status === "PROBATION"
      ? "bg-amber-500"
      : status === "SUSPENDED" || status === "DECEASED"
      ? "bg-destructive"
      : "bg-muted-foreground";

  return (
    <Badge variant={statusVariant(status)} className={cn("gap-1.5", isMy && "mm-text")}>
      <span className={cn("h-1.5 w-1.5 rounded-full", dotColor)} aria-hidden="true" />
      {label}
    </Badge>
  );
}

export function EmployeesClient({
  canManage,
  currentEmployeeId,
}: {
  canManage: boolean;
  currentEmployeeId: string | null;
}) {
  const { toast } = useToast();
  const { t, bi, isMy } = useT();

  // Filters
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);

  // Data
  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<EmployeeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [departments, setDepartments] = useState<DeptLite[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  // Dialogs
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Debounce search (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Load departments for filter
  useEffect(() => {
    let cancelled = false;
    fetch("/api/org-structure")
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data?.departments) setDepartments(data.departments);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch employees
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (departmentId) params.set("departmentId", departmentId);
    if (status) params.set("status", status);
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));

    fetch(`/api/employees?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.employees) return;
        setRows(data.employees);
        setTotal(data.total ?? 0);
        if (data.stats) setStats(data.stats);
        const totalPages = Math.max(
          1,
          Math.ceil((data.total ?? 0) / (data.pageSize || pageSize))
        );
        if (data.page > totalPages) setPage(totalPages);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [q, departmentId, status, page, pageSize, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/employees/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({
          title: t("common.error"),
          description: data.error ?? t("common.error"),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: t("common.deleted"),
        description: `${deleteTarget.employeeNo} · ${bi(
          `${deleteTarget.firstName} ${deleteTarget.lastName}`,
          deleteTarget.fullNameMy
        )}`,
      });
      setDeleteTarget(null);
      setReloadKey((k) => k + 1);
    } catch {
      toast({
        title: t("common.error"),
        description: "Could not reach the server.",
        variant: "destructive",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            <T k="employees.title" />
          </h1>
          <p className="text-sm text-muted-foreground">
            <T k="employees.subtitle" />
          </p>
        </div>
        {canManage ? (
          <Button
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
            className="self-start shadow-sm sm:self-auto"
          >
            <Plus className="mr-2 h-4 w-4" /> <T k="employees.add" />
          </Button>
        ) : null}
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          icon={UsersRound}
          label={t("dashboard.statEmployees") || "Total Staff"}
          value={stats?.total ?? total}
          variant="primary"
        />
        <StatCard
          icon={UserCheck}
          label={t("common.active") || "Active Staff"}
          value={stats?.active ?? "-"}
          variant="emerald"
        />
        <StatCard
          icon={Clock}
          label={t("status.PROBATION") || "On Probation"}
          value={stats?.probation ?? "-"}
          variant="amber"
        />
        <StatCard
          icon={Building2}
          label={t("dashboard.statDepartments") || "Departments"}
          value={stats?.departments ?? departments.length}
          variant="blue"
        />
      </div>

      {/* Main Directory Card */}
      <div className="glass-card space-y-4 rounded-xl p-4 shadow-sm sm:p-6">
        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder={t("common.search")}
              className="pl-8"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search employees"
            />
          </div>

          <Select
            value={departmentId || "all"}
            onValueChange={(v) => {
              setDepartmentId(v === "all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-48" aria-label="Filter by department">
              <SelectValue placeholder={t("common.allDepartments")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.allDepartments")}</SelectItem>
              {departments.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  <MmText>{d.name}</MmText>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={status || "all"}
            onValueChange={(v) => {
              setStatus(v === "all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full sm:w-40" aria-label="Filter by status">
              <SelectValue placeholder={t("common.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("common.allStatuses")}</SelectItem>
              {EMPLOYEE_STATUSES.map((s) => (
                <SelectItem key={s} value={s} className={isMy ? "mm-text" : ""}>
                  {t(`status.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <span className="text-xs font-medium text-muted-foreground sm:ml-auto">
            {total} {total === 1 ? "employee" : "employees"}
          </span>
        </div>

        {/* Directory Table */}
        <div className="overflow-x-auto rounded-lg border bg-card/40">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead><T k="common.employee" /></TableHead>
                <TableHead><T k="employees.employeeNo" /></TableHead>
                <TableHead><T k="common.department" /></TableHead>
                <TableHead><T k="common.position" /></TableHead>
                <TableHead><T k="common.status" /></TableHead>
                <TableHead><T k="common.type" /></TableHead>
                <TableHead className="text-right"><T k="employees.baseSalary" /></TableHead>
                <TableHead className="text-right"><T k="common.actions" /></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && rows.length === 0
                ? Array.from({ length: 6 }).map((_, i) => (
                    <TableRow key={`skeleton-${i}`}>
                      <TableCell colSpan={8} className="py-3">
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : rows.map((e) => (
                    <TableRow key={e.id} className="transition-colors hover:bg-muted/40">
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {e.photoUrl ? (
                            <img
                              src={e.photoUrl}
                              alt={`${e.firstName} ${e.lastName}`}
                              className="h-10 w-10 shrink-0 rounded-full border object-cover shadow-xs"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary shadow-xs">
                              {initials(e.firstName, e.lastName)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              <MmText>
                                {bi(`${e.firstName} ${e.lastName}`, e.fullNameMy)}
                              </MmText>
                            </p>
                            {e.fullNameMy ? (
                              isMy ? (
                                <span className="block truncate text-xs text-muted-foreground">
                                  {e.firstName} {e.lastName}
                                </span>
                              ) : (
                                <MmText className="block truncate text-xs text-muted-foreground">
                                  {e.fullNameMy}
                                </MmText>
                              )
                            ) : null}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <span className="rounded-md bg-muted/60 px-2 py-0.5 font-mono text-xs font-medium text-foreground">
                          {e.employeeNo}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="truncate">
                            <MmText>{e.department?.name ?? "-"}</MmText>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <span className="truncate">
                            <MmText>{e.position?.title ?? "-"}</MmText>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          status={e.status}
                          label={t(`status.${e.status}`)}
                          isMy={isMy}
                        />
                      </TableCell>
                      <TableCell
                        className={`text-sm text-muted-foreground${
                          isMy ? " mm-text" : ""
                        }`}
                      >
                        {t(`status.${e.employmentType}`)}
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium tabular-nums text-foreground">
                        {formatMoney(e.baseSalary)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            asChild
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 hover:bg-primary/10 hover:text-primary"
                            title={t("common.view")}
                          >
                            <Link href={`/dashboard/employees/${e.id}`}>
                              <Eye className="h-4 w-4" />
                              <span className="sr-only">
                                {t("common.view")} {e.firstName} {e.lastName}
                              </span>
                            </Link>
                          </Button>
                          {canManage ? (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 hover:bg-accent"
                                title={t("common.edit")}
                                onClick={() => {
                                  setEditing(e);
                                  setFormOpen(true);
                                }}
                              >
                                <Pencil className="h-4 w-4" />
                                <span className="sr-only">
                                  {t("common.edit")} {e.firstName} {e.lastName}
                                </span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                                title={t("common.delete")}
                                onClick={() => setDeleteTarget(e)}
                              >
                                <Trash2 className="h-4 w-4" />
                                <span className="sr-only">
                                  {t("common.delete")} {e.firstName} {e.lastName}
                                </span>
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
              {!loading && rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-14 text-center">
                    <UsersRound className="mx-auto h-10 w-10 text-muted-foreground/40" />
                    <p className="mt-2 text-sm font-medium text-foreground">
                      <T k="common.noResults" />
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Try adjusting your search keywords or filter settings.
                    </p>
                    {canManage ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-4"
                        onClick={() => {
                          setEditing(null);
                          setFormOpen(true);
                        }}
                      >
                        <Plus className="mr-2 h-4 w-4" /> <T k="employees.add" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>

        {/* Card Pagination Footer */}
        <div className="flex flex-col items-center justify-between gap-3 pt-1 sm:flex-row">
          <p className="text-xs font-medium text-muted-foreground">
            {total > 0
              ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(
                  page * pageSize,
                  total
                )} of ${total} employees`
              : "No employees"}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className={cn("h-8 px-3 text-xs", isMy && "mm-text")}
            >
              <ChevronLeft className="mr-1 h-3.5 w-3.5" /> {t("common.previous")}
            </Button>
            <span className="min-w-20 text-center text-xs text-muted-foreground">
              {t("common.pageOf")
                .replace("{page}", String(page))
                .replace("{pages}", String(totalPages))}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className={cn("h-8 px-3 text-xs", isMy && "mm-text")}
            >
              {t("common.next")} <ChevronRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Dialog: Add / Edit Employee */}
      <EmployeeFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        employee={editing}
        currentEmployeeId={currentEmployeeId}
        onSaved={() => {
          setReloadKey((k) => k + 1);
        }}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("common.confirmDelete")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Are you sure you want to remove ${bi(
                    `${deleteTarget.firstName} ${deleteTarget.lastName}`,
                    deleteTarget.fullNameMy
                  )} (${deleteTarget.employeeNo})?`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? (
                <>
                  <Trash2 className="mr-2 h-4 w-4 animate-spin" />{" "}
                  {t("common.deleting")}
                </>
              ) : (
                t("common.delete")
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
