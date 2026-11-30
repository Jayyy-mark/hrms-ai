import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { getRoleByKey } from "@/lib/roles";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { MmText } from "@/components/shared/mm-text";
import { translate } from "@/lib/i18n/registry";
import { StatCard } from "@/components/features/dashboard/stat-card";
import {
  AttendanceTrendChart,
  DepartmentDonutChart,
} from "@/components/features/dashboard/dashboard-charts";
import { ROLE_LABELS, formatDate, formatMoney } from "@/lib/constants";
import { getServerLang, makeT, serverBi, type Lang } from "@/lib/i18n/server";
import {
  yangonDateString,
  yangonMidnightUtc,
  yangonNow,
  yangonTodayMidnightUtc,
} from "@/lib/yangon-time";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Megaphone,
  PartyPopper,
  Pin,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

// Matches the role groupings used across the app (see src/lib/nav.ts).
const MANAGEMENT_ROLES = ["SUPER_ADMIN", "ADMIN", "HR"];

type LeaveRow = {
  id: string;
  employeeName: string;
  nameMy: string | null;
  typeName: string;
  typeNameMy: string | null;
  startDate: string;
  endDate: string;
  days: number;
  status: string;
};

type ActivityVM = {
  action: string;
  entity: string;
  userName: string | null;
  createdAt: string;
  relative: string;
};

const LEAVE_STATUS_BADGE: Record<
  string,
  {
    label: string;
    variant: "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info";
  }
> = {
  PENDING: { label: "Pending", variant: "warning" },
  APPROVED: { label: "Approved", variant: "success" },
  REJECTED: { label: "Rejected", variant: "destructive" },
  CANCELLED: { label: "Cancelled", variant: "secondary" },
};

function LeaveStatusBadge({ status, lang }: { status: string; lang: Lang }) {
  const cfg = LEAVE_STATUS_BADGE[status] ?? null;
  return (
    <Badge variant={cfg?.variant ?? "outline"} className={`shrink-0 ${lang === "my" ? "mm-text" : ""}`}>
      {translate(lang, `status.${status}`)}
    </Badge>
  );
}

function timeAgo(d: Date, lang: Lang): string {
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return translate(lang, "dashboard.justNow");
  if (mins < 60) return translate(lang, "dashboard.minAgo").replace("{n}", String(mins));
  const hours = Math.floor(mins / 60);
  if (hours < 24) return translate(lang, "dashboard.hourAgo").replace("{n}", String(hours));
  const days = Math.floor(hours / 24);
  if (days < 7) return translate(lang, "dashboard.dayAgo").replace("{n}", String(days));
  return formatDate(d);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? "?";
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : "";
  return (first + last).toUpperCase();
}

function fmtDays(days: number): string {
  return `${Number.isInteger(days) ? days : days.toFixed(1)}d`;
}

function dateRange(startIso: string, endIso: string): string {
  const s = new Date(startIso);
  const e = new Date(endIso);
  const sameDay =
    s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth() && s.getDate() === e.getDate();
  return sameDay ? formatDate(s) : `${formatDate(s)} → ${formatDate(e)}`;
}

function EmptyState({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed bg-card/60 px-4 py-8 text-center text-sm text-muted-foreground">
      {text}
    </p>
  );
}

export default async function DashboardPage() {
  const session = await getSession();
  const lang = await getServerLang();
  const t = makeT(lang);
  const isManagement = MANAGEMENT_ROLES.includes(session?.role ?? "");

  // Yangon (UTC+6:30) calendar — matches the attendance module's storage
  // convention: attendance.date = real UTC instant of Yangon midnight and the
  // server runs in UTC, so day windows must be built from Yangon midnights.
  const YANGON_OFFSET = 6.5 * 3600000;
  const dayStart = yangonTodayMidnightUtc();
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600000);
  const yNow = yangonNow();
  const monthStart = new Date(Date.UTC(yNow.getFullYear(), yNow.getMonth(), 1) - YANGON_OFFSET);
  const nextMonthStart = new Date(Date.UTC(yNow.getFullYear(), yNow.getMonth() + 1, 1) - YANGON_OFFSET);
  const trendStart = new Date(dayStart.getTime() - 13 * 24 * 3600000);

  const [
    roleRecord,
    totalEmployees,
    activeEmployees,
    totalDepartments,
    newThisMonth,
    payrollAgg,
    attendanceGroups,
    pendingLeaves,
    deptGroups,
    deptRows,
    trendRows,
    upcomingHolidays,
    hireRows,
    activityRows,
    leaveQuery,
    announcements,
  ] = await Promise.all([
    // Role display name — cached per request & shared with DashboardLayout.
    session ? getRoleByKey(session.role) : Promise.resolve(null),
    // totals
    db.employee.count({ where: { isDeleted: false } }),
    db.employee.count({ where: { isDeleted: false, status: "ACTIVE" } }),
    db.department.count(),
    db.employee.count({
      where: { isDeleted: false, joinDate: { gte: monthStart, lt: nextMonthStart } },
    }),
    db.employee.aggregate({
      _sum: { baseSalary: true },
      where: { isDeleted: false, status: "ACTIVE" },
    }),
    // attendance today grouped by status
    db.attendance.groupBy({
      by: ["status"],
      _count: { _all: true },
      where: { date: { gte: dayStart, lt: dayEnd } },
    }),
    // pending leaves count
    db.leaveRequest.count({ where: { status: "PENDING" } }),
    // department distribution (top 8)
    db.employee.groupBy({
      by: ["departmentId"],
      _count: { _all: true },
      where: { isDeleted: false, departmentId: { not: null } },
      orderBy: { _count: { departmentId: "desc" } },
      take: 8,
    }),
    db.department.findMany({ select: { id: true, name: true } }),
    // attendance rows for last 14 days
    db.attendance.findMany({
      where: { date: { gte: trendStart, lt: dayEnd } },
      select: { date: true, status: true },
    }),
    // upcoming holidays
    db.holiday.findMany({
      where: { isActive: true, date: { gte: dayStart } },
      orderBy: { date: "asc" },
      take: 3,
      select: { name: true, nameMy: true, date: true },
    }),
    // recent hires
    db.employee.findMany({
      where: { isDeleted: false },
      orderBy: { joinDate: "desc" },
      take: 5,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        fullNameMy: true,
        joinDate: true,
        position: { select: { title: true } },
        department: { select: { name: true } },
      },
    }),
    // audit activity (management only)
    isManagement
      ? db.auditLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 8,
          select: { action: true, entity: true, userName: true, createdAt: true },
        })
      : Promise.resolve([]),
    // leave card: pending queue for management, own requests otherwise
    isManagement
      ? db.leaveRequest.findMany({
          where: { status: "PENDING" },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            startDate: true,
            endDate: true,
            days: true,
            status: true,
            employee: { select: { firstName: true, lastName: true, fullNameMy: true } },
            leaveType: { select: { name: true, nameMy: true } },
          },
        })
      : db.leaveRequest.findMany({
          where: { employeeId: session?.employeeId ?? "__none__" },
          orderBy: { createdAt: "desc" },
          take: 5,
          select: {
            id: true,
            startDate: true,
            endDate: true,
            days: true,
            status: true,
            employee: { select: { firstName: true, lastName: true, fullNameMy: true } },
            leaveType: { select: { name: true, nameMy: true } },
          },
        }),
    // announcements: pinned first, then latest
    db.announcement.findMany({
      where: { isActive: true },
      orderBy: [{ isPinned: "desc" }, { createdAt: "desc" }],
      take: 3,
    }),
  ]);

  // ── attendance today ──
  const countByStatus = (status: string) =>
    attendanceGroups.find((g) => g.status === status)?._count._all ?? 0;
  const presentToday = countByStatus("PRESENT") + countByStatus("HALF_DAY");
  const lateToday = countByStatus("LATE");
  const totalRecordsToday = attendanceGroups.reduce((sum, g) => sum + g._count._all, 0);
  const notCheckedIn = Math.max(0, activeEmployees - totalRecordsToday);
  const monthlyPayrollBase = payrollAgg._sum.baseSalary ?? 0;

  // ── attendance trend (last 14 Yangon calendar days) ──
  const yangonDayLabel = (midnight: Date) => {
    const [y, m, d] = yangonDateString(midnight).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    });
  };
  const trendMap = new Map<number, { date: string; present: number; late: number; absent: number }>();
  for (let i = 0; i < 14; i++) {
    const midnightMs = dayStart.getTime() + (i - 13) * 24 * 3600000;
    trendMap.set(midnightMs, {
      date: yangonDayLabel(new Date(midnightMs)),
      present: 0,
      late: 0,
      absent: 0,
    });
  }
  for (const row of trendRows) {
    const point = trendMap.get(yangonMidnightUtc(row.date).getTime());
    if (!point) continue;
    if (row.status === "PRESENT" || row.status === "HALF_DAY") point.present += 1;
    else if (row.status === "LATE") point.late += 1;
    else if (row.status === "ABSENT") point.absent += 1;
  }
  const trendData = Array.from(trendMap.values());

  // ── department distribution ──
  const deptNameById = new Map(deptRows.map((d) => [d.id, d.name]));
  const pieData = deptGroups.map((g) => ({
    name: deptNameById.get(g.departmentId ?? "") ?? "Unknown",
    count: g._count._all,
  }));
  const deptDescription =
    totalDepartments > 8
      ? t("dashboard.top8of").replace("{n}", String(totalDepartments))
      : "";

  // ── leave card rows ──
  const leaveRows: LeaveRow[] = leaveQuery.map((r) => ({
    id: r.id,
    employeeName: `${r.employee.firstName} ${r.employee.lastName}`.trim(),
    nameMy: r.employee.fullNameMy ?? null,
    typeName: r.leaveType.name,
    typeNameMy: r.leaveType.nameMy ?? null,
    startDate: r.startDate.toISOString(),
    endDate: r.endDate.toISOString(),
    days: r.days,
    status: r.status,
  }));

  // ── holidays ──
  const holidayRows = upcomingHolidays.map((h) => {
    const daysUntil = Math.max(0, Math.round((h.date.getTime() - dayStart.getTime()) / 86400000));
    return {
      key: `${h.name}-${h.date.toISOString()}`,
      name: h.name,
      nameMy: h.nameMy ?? null,
      dayLabel: String(h.date.getDate()),
      monthLabel: h.date.toLocaleDateString("en-GB", { month: "short" }),
      untilLabel:
        daysUntil === 0
          ? t("dashboard.today")
          : daysUntil === 1
            ? t("dashboard.tomorrow")
            : t("dashboard.inDays").replace("{n}", String(daysUntil)),
    };
  });

  // ── recent hires ──
  const hireList = hireRows.map((e) => {
    const name = `${e.firstName} ${e.lastName}`.trim();
    return {
      id: e.id,
      name,
      nameMy: e.fullNameMy ?? null,
      position: e.position?.title ?? "—",
      department: e.department?.name ?? "—",
      joinDate: formatDate(e.joinDate),
      initials: initialsOf(name),
    };
  });

  // ── recent activity (management only) ──
  const activityList: ActivityVM[] = isManagement
    ? activityRows.map((a) => ({
        action: a.action,
        entity: a.entity,
        userName: a.userName ?? null,
        createdAt: a.createdAt.toISOString(),
        relative: timeAgo(a.createdAt, lang),
      }))
    : [];

  // ── announcements ──
  const announcementRows = announcements.map((a) => ({
    id: a.id,
    title: a.title,
    titleMy: a.titleMy ?? null,
    content: a.content,
    contentMy: a.contentMy ?? null,
    isPinned: a.isPinned,
    createdAt: formatDate(a.createdAt),
  }));

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-semibold tracking-tight ${lang === "my" ? "mm-text" : ""}`}>
            {t("dashboard.welcome")}{session?.name ? `, ${session.name}` : ""}
          </h1>
        </div>
        {session ? (
          <Badge className={lang === "my" ? "mm-text" : ""}>
            {roleRecord?.name ?? t(`status.${session.role}`)}
          </Badge>
        ) : null}
      </header>

      {/* Stat cards */}
      <section aria-label="Key statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("dashboard.totalEmployees")}
          value={String(totalEmployees)}
          sub={`${activeEmployees} ${t("dashboard.active")} · ${newThisMonth} ${t("dashboard.newThisMonth")}`}
          icon={Users}
        />
        <StatCard
          label={t("dashboard.monthlyBasePayroll")}
          value={formatMoney(monthlyPayrollBase)}
          sub={t("dashboard.baseSalaries")}
          icon={Wallet}
        />
        <StatCard
          label={t("dashboard.todaysAttendance")}
          value={String(presentToday + lateToday)}
          sub={`${notCheckedIn} ${t("dashboard.notCheckedInCount")}`}
          icon={CalendarClock}
        />
        <StatCard
          label={t("dashboard.pendingLeaves")}
          value={String(pendingLeaves)}
          sub={t("dashboard.awaitingApproval")}
          icon={CalendarDays}
        />
      </section>

      {/* Charts */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card className="glass-card min-w-0 border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("dashboard.headcountByDept")}
            </CardTitle>
            {deptDescription ? (
              <CardDescription className={lang === "my" ? "mm-text" : ""}>{deptDescription}</CardDescription>
            ) : null}
          </CardHeader>
          <CardContent>
            {pieData.length === 0 ? (
              <EmptyState text={t("dashboard.noDeptsYet")} />
            ) : (
              <DepartmentDonutChart data={pieData} />
            )}
          </CardContent>
        </Card>

        <Card className="glass-card min-w-0 border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("dashboard.attendanceTrend")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AttendanceTrendChart data={trendData} />
          </CardContent>
        </Card>
      </section>

      {/* Leaves + Holidays */}
      <section className="grid gap-4 lg:grid-cols-3">
        <Card className="glass-card min-w-0 border-0 lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <ClipboardList className="h-4 w-4 text-primary" aria-hidden="true" />
              {isManagement ? t("dashboard.pendingLeaveTitle") : t("dashboard.myLeaveTitle")}
            </CardTitle>
            <CardDescription className={lang === "my" ? "mm-text" : ""}>
              {isManagement ? t("dashboard.pendingLeavesSub") : t("dashboard.myLeavesSub")}
            </CardDescription>
            {isManagement ? (
              <CardAction>
                <Button asChild variant="outline" size="sm">
                  <Link href="/dashboard/leave">
                    {t("dashboard.review")}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            {leaveRows.length === 0 ? (
              <EmptyState
                text={isManagement ? t("dashboard.noPending") : t("dashboard.noOwnLeaves")}
              />
            ) : (
              <ul className="space-y-2.5">
                {leaveRows.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center gap-3 rounded-lg border bg-card/60 p-3 transition-colors hover:bg-accent/40"
                  >
                    {isManagement ? (
                      <Avatar className="h-9 w-9 border">
                        <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                          {initialsOf(r.employeeName)}
                        </AvatarFallback>
                      </Avatar>
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <CalendarDays className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      {isManagement ? (
                        <p className="truncate text-sm font-medium">
                          <MmText>{r.nameMy ? `${r.employeeName} · ${r.nameMy}` : r.employeeName}</MmText>
                        </p>
                      ) : null}
                      <p className="truncate text-xs text-muted-foreground">
                        <MmText>{r.typeName}</MmText>
                        {" · "}
                        {dateRange(r.startDate, r.endDate)}
                      </p>
                    </div>
                    {isManagement ? (
                      <Badge variant="secondary" className="shrink-0">
                        {fmtDays(r.days)}
                      </Badge>
                    ) : (
                      <LeaveStatusBadge status={r.status} lang={lang} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="glass-card min-w-0 border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <PartyPopper className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("dashboard.upcomingHolidays")}
            </CardTitle>
            <CardDescription className={lang === "my" ? "mm-text" : ""}>{t("dashboard.next3Holidays")}</CardDescription>
          </CardHeader>
          <CardContent>
            {holidayRows.length === 0 ? (
              <EmptyState text={t("dashboard.noHolidaysScheduled")} />
            ) : (
              <ul className="space-y-3">
                {holidayRows.map((h) => (
                  <li key={h.key} className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-primary/10 leading-tight text-primary">
                      <span className="text-sm font-semibold">{h.dayLabel}</span>
                      <span className="text-[10px] uppercase">{h.monthLabel}</span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`truncate text-sm font-medium ${lang === "my" ? "mm-text" : ""}`}>
                        {serverBi(lang, h.name, h.nameMy)}
                      </p>
                    </div>
                    <Badge variant="outline" className="shrink-0">
                      {h.untilLabel}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Recent hires + activity */}
      <section className={isManagement ? "grid gap-4 lg:grid-cols-2" : "grid gap-4"}>
        <Card className="glass-card min-w-0 border-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
              {t("dashboard.recentHires")}
            </CardTitle>
            <CardDescription className={lang === "my" ? "mm-text" : ""}>{t("dashboard.latestTeam")}</CardDescription>
          </CardHeader>
          <CardContent>
            {hireList.length === 0 ? (
              <EmptyState text={t("dashboard.noHiresYet")} />
            ) : (
              <ul className="space-y-3">
                {hireList.map((h) => (
                  <li key={h.id} className="flex items-center gap-3">
                    <Avatar className="h-9 w-9 border">
                      <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                        {h.initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        <MmText>{h.name}</MmText>
                        {h.nameMy ? (
                          <span className="text-muted-foreground">
                            {" · "}
                            <MmText>{h.nameMy}</MmText>
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        <MmText>{h.position}</MmText>
                        {" · "}
                        <MmText>{h.department}</MmText>
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{h.joinDate}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {isManagement ? (
          <Card className="glass-card min-w-0 border-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("dashboard.activity")}
              </CardTitle>
              <CardDescription className={lang === "my" ? "mm-text" : ""}>{t("dashboard.latestActions")}</CardDescription>
            </CardHeader>
            <CardContent>
              {activityList.length === 0 ? (
                <EmptyState text={t("dashboard.noActivity")} />
              ) : (
                <ul className="max-h-80 space-y-3 overflow-y-auto pr-1">
                  {activityList.map((a, i) => (
                    <li key={`${a.createdAt}-${i}`} className="flex items-start gap-3">
                      <Badge variant="outline" className="shrink-0 uppercase">
                        {a.action}
                      </Badge>
                      <p className="min-w-0 flex-1 truncate text-sm">
                        <MmText>{a.entity}</MmText>
                        {a.userName ? (
                          <span className="text-muted-foreground">
                            {" · "}
                            <MmText>{a.userName}</MmText>
                          </span>
                        ) : null}
                      </p>
                      <span className="shrink-0 text-xs text-muted-foreground">{a.relative}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        ) : null}
      </section>

      {/* Announcements */}
      <Card className="glass-card min-w-0 border-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Megaphone className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("dashboard.recentAnnouncements")}
          </CardTitle>
          <CardAction>
            <Link
              href="/dashboard/announcements"
              className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              {t("dashboard.viewAll")}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </CardAction>
        </CardHeader>
        <CardContent className="space-y-3">
          {announcementRows.length === 0 ? (
            <EmptyState text={t("dashboard.noAnnouncements")} />
          ) : (
            announcementRows.map((a) => (
              <article key={a.id} className="rounded-lg border bg-card/60 p-4">
                <div className="flex items-center gap-2">
                  <p className={`min-w-0 flex-1 truncate font-medium ${lang === "my" ? "mm-text" : ""}`}>
                    {serverBi(lang, a.title, a.titleMy)}
                  </p>
                  {a.isPinned ? (
                    <Badge variant="secondary" className="shrink-0">
                      <Pin className="h-3 w-3" aria-hidden="true" />
                      {t("dashboard.pinned")}
                    </Badge>
                  ) : null}
                </div>
                <p className={`mt-1.5 line-clamp-2 text-sm text-muted-foreground ${lang === "my" ? "mm-text" : ""}`}>
                  {serverBi(lang, a.content, a.contentMy)}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">{a.createdAt}</p>
              </article>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
