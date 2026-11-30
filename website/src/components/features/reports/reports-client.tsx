"use client";

// Reports — workforce analytics: headcount, attendance, leave, payroll, turnover.
// All datasets load in parallel on mount; each card renders a Skeleton until its
// data arrives, and t("reports.noData") when the dataset is empty.
import { useEffect, useState, type ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MmText } from "@/components/shared/mm-text";
import { useT } from "@/lib/i18n";
import { formatMoney } from "@/lib/constants";
import { StatCard } from "@/components/features/dashboard/stat-card";
import { UserMinus, UserPlus, Users } from "lucide-react";

// ─── Types ───────────────────────────────────────────────────────────

type NamedCount = { name: string; nameMy?: string | null; count: number };

type HeadcountData = {
  byDepartment: NamedCount[];
  byGender: { name: string; count: number }[];
  byType: { name: string; count: number }[];
};

type AttendanceDay = {
  date: string;
  label: string;
  present: number;
  late: number;
  absent: number;
  onLeave: number;
  total: number;
  attendanceRate: number;
};

type AttendanceData = { days: AttendanceDay[]; overallRate: number };

type LeaveUsageData = {
  usage: { leaveTypeName: string; nameMy: string | null; days: number }[];
  pendingCount: number;
  year: number;
};

type PayrollData = { periods: { name: string; totalNet: number; paid: number; count: number }[] };

type TurnoverData = { headcount: number; joinedThisYear: number; leftThisYear: number; currentYear: number };

type Slot<T> = { data: T | null; loading: boolean; failed: boolean };

// ─── Chart styling (mirrors dashboard-charts.tsx) ────────────────────

const CHART_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

const TOOLTIP_STYLE = {
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--popover)",
  color: "var(--popover-foreground)",
  fontSize: 12,
  boxShadow: "0 8px 24px -8px rgb(0 0 0 / 0.18)",
} as const;

const AXIS_TICK = { fontSize: 11, fill: "var(--muted-foreground)" } as const;

function truncateLabel(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** "12500000" → "12.5M Ks" — compact axis/label formatting for MMK sums. */
function compactKs(kyat: number): string {
  const abs = Math.abs(kyat);
  if (abs >= 1_000_000) return `${(kyat / 1_000_000).toFixed(1).replace(/\.0$/, "")}M Ks`;
  if (abs >= 1_000) return `${(kyat / 1_000).toFixed(1).replace(/\.0$/, "")}K Ks`;
  return `${kyat} Ks`;
}

// ─── Shared card shell ───────────────────────────────────────────────

function ChartCard({
  title,
  description,
  loading,
  empty,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  loading: boolean;
  empty: boolean;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <Card className={`glass-card border-0 ${className ?? ""}`}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold leading-snug">{title}</CardTitle>
        {description ? <div className="text-xs text-muted-foreground">{description}</div> : null}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-72 w-full" aria-hidden="true" />
        ) : empty ? (
          <div className="flex h-72 items-center justify-center text-sm text-muted-foreground">
            <span className="mm-text">{t("reports.noData")}</span>
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

/** Donut with center total + legend list below (same recipe as the dashboard donut). */
function DonutWithLegend({
  data,
  centerLabel,
}: {
  data: { name: string; count: number }[];
  centerLabel: string;
}) {
  const total = data.reduce((sum, d) => sum + d.count, 0);

  return (
    <div>
      <div className="relative h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="name"
              innerRadius="62%"
              outerRadius="85%"
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((entry, index) => (
                <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tracking-tight">{total}</span>
          <span className="mm-text text-xs text-muted-foreground">{centerLabel}</span>
        </div>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {data.map((d, index) => (
          <li key={d.name} className="flex min-w-0 items-center gap-2 text-sm">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: CHART_COLORS[index % CHART_COLORS.length] }}
              aria-hidden="true"
            />
            <span className="mm-text truncate" title={d.name}>
              {d.name}
            </span>
            <span className="ml-auto shrink-0 font-medium">{d.count}</span>
            <span className="w-10 shrink-0 text-right text-xs text-muted-foreground">
              {total > 0 ? Math.round((d.count / total) * 100) : 0}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Main client ─────────────────────────────────────────────────────

const INIT: Slot<never> = { data: null, loading: true, failed: false };

export function ReportsClient() {
  const { t, bi } = useT();

  const [headcount, setHeadcount] = useState<Slot<HeadcountData>>(INIT);
  const [attendance, setAttendance] = useState<Slot<AttendanceData>>(INIT);
  const [leaves, setLeaves] = useState<Slot<LeaveUsageData>>(INIT);
  const [payroll, setPayroll] = useState<Slot<PayrollData>>(INIT);
  const [turnover, setTurnover] = useState<Slot<TurnoverData>>(INIT);

  useEffect(() => {
    const controller = new AbortController();

    const get = async <T,>(url: string): Promise<T> => {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()) as T;
    };

    Promise.allSettled([
      get<HeadcountData>("/api/reports/headcount"),
      get<AttendanceData>("/api/reports/attendance"),
      get<LeaveUsageData>("/api/reports/leaves"),
      get<PayrollData>("/api/reports/payroll"),
      get<TurnoverData>("/api/reports/turnover"),
    ]).then(([h, a, l, p, tn]) => {
      setHeadcount({
        data: h.status === "fulfilled" ? h.value : null,
        loading: false,
        failed: h.status === "rejected",
      });
      setAttendance({
        data: a.status === "fulfilled" ? a.value : null,
        loading: false,
        failed: a.status === "rejected",
      });
      setLeaves({
        data: l.status === "fulfilled" ? l.value : null,
        loading: false,
        failed: l.status === "rejected",
      });
      setPayroll({
        data: p.status === "fulfilled" ? p.value : null,
        loading: false,
        failed: p.status === "rejected",
      });
      setTurnover({
        data: tn.status === "fulfilled" ? tn.value : null,
        loading: false,
        failed: tn.status === "rejected",
      });
    });

    return () => controller.abort();
  }, []);

  /** Dict label with a raw-value fallback for unexpected status strings. */
  const statusLabel = (value: string): string => {
    const key = `status.${value}`;
    const label = t(key);
    return label === key ? value : label;
  };

  // Derived chart data
  const deptData =
    headcount.data?.byDepartment.map((d) => ({ ...d, displayName: bi(d.name, d.nameMy) })) ?? [];
  const genderData = headcount.data?.byGender.map((g) => ({ name: statusLabel(g.name), count: g.count })) ?? [];
  const typeData = headcount.data?.byType.map((g) => ({ name: statusLabel(g.name), count: g.count })) ?? [];

  const days = attendance.data?.days ?? [];
  const sumBy = (key: "present" | "late" | "absent" | "onLeave") =>
    days.reduce((sum, d) => sum + d[key], 0);
  const presentSum = sumBy("present");
  const lateSum = sumBy("late");
  const absentSum = sumBy("absent");
  const onLeaveSum = sumBy("onLeave");

  const leaveData =
    leaves.data?.usage.map((u) => ({
      ...u,
      displayName: bi(u.leaveTypeName, u.nameMy),
    })) ?? [];

  const payrollPeriods = payroll.data?.periods ?? [];

  const miniStat = (label: string, value: string, color?: string) => (
    <div className="rounded-lg border bg-background/60 p-3">
      <p className="mm-text text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tracking-tight" style={color ? { color } : undefined}>
        {value}
      </p>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. Headcount by Department — horizontal bars with value labels */}
        <ChartCard
          title={<span className="mm-text">{t("reports.headcount")}</span>}
          loading={headcount.loading}
          empty={!headcount.loading && (!headcount.data || deptData.length === 0)}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deptData} layout="vertical" margin={{ top: 8, right: 36, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="displayName"
                  width={110}
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(value: string) => truncateLabel(String(value), 14)}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  formatter={(value, name) => [`${value} ${t("reports.employees")}`, String(name)]}
                />
                <Bar dataKey="count" fill="var(--chart-1)" maxBarSize={18} radius={[0, 3, 3, 0]}>
                  <LabelList
                    dataKey="count"
                    position="right"
                    style={{ fill: "var(--foreground)", fontSize: 11 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* 2. Gender Distribution — donut + legend */}
        <ChartCard
          title={<span className="mm-text">{t("reports.gender")}</span>}
          loading={headcount.loading}
          empty={!headcount.loading && (!headcount.data || genderData.length === 0)}
        >
          <DonutWithLegend data={genderData} centerLabel={t("reports.employees")} />
        </ChartCard>

        {/* 3. Employment Types — donut + legend */}
        <ChartCard
          title={<span className="mm-text">{t("reports.employmentTypes")}</span>}
          loading={headcount.loading}
          empty={!headcount.loading && (!headcount.data || typeData.length === 0)}
        >
          <DonutWithLegend data={typeData} centerLabel={t("reports.employees")} />
        </ChartCard>

        {/* 4. Attendance (30d) — overall rate stat + rate area chart + status sums */}
        <ChartCard
          title={<span className="mm-text">{t("reports.attendance30")}</span>}
          description={
            days.length > 0 ? (
              <span>
                {days[0]?.label} – {days[days.length - 1]?.label}
              </span>
            ) : undefined
          }
          loading={attendance.loading}
          empty={!attendance.loading && (!attendance.data || attendance.failed)}
          className="lg:col-span-2"
        >
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {miniStat(t("reports.attendanceRate"), `${attendance.data?.overallRate ?? 0}%`, "var(--chart-1)")}
            {miniStat(t("reports.present"), String(presentSum))}
            {miniStat(t("reports.late"), String(lateSum))}
            {miniStat(t("reports.absent"), String(absentSum))}
            {miniStat(t("reports.onLeave"), String(onLeaveSum))}
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={days} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="attRateFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  minTickGap={18}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                  tickFormatter={(value: number) => `${value}%`}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                  formatter={(value, name) => [`${value}%`, String(name)]}
                />
                <Area
                  type="monotone"
                  dataKey="attendanceRate"
                  name={t("reports.attendanceRate")}
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill="url(#attRateFill)"
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* 5. Leave Usage — days used per leave type this year */}
        <ChartCard
          title={<span className="mm-text">{t("reports.leaveUsage")}</span>}
          loading={leaves.loading}
          empty={!leaves.loading && (!leaves.data || leaveData.length === 0)}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leaveData} margin={{ top: 24, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="displayName"
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tickFormatter={(value: string) => truncateLabel(String(value), 10)}
                />
                <YAxis
                  allowDecimals={false}
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  width={40}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  formatter={(value, name) => [`${value} ${t("reports.days")}`, String(name)]}
                />
                <Bar dataKey="days" fill="var(--chart-2)" maxBarSize={36} radius={[3, 3, 0, 0]}>
                  <LabelList
                    dataKey="days"
                    position="top"
                    style={{ fill: "var(--foreground)", fontSize: 11 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        {/* 6. Payroll Cost — total net pay per period (compact MMK) */}
        <ChartCard
          title={<span className="mm-text">{t("reports.payrollCost")}</span>}
          loading={payroll.loading}
          empty={!payroll.loading && (!payroll.data || payrollPeriods.length === 0)}
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={payrollPeriods} margin={{ top: 24, right: 8, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis dataKey="name" tick={AXIS_TICK} tickLine={false} axisLine={false} />
                <YAxis
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={false}
                  width={64}
                  tickFormatter={(value: number) => compactKs(Number(value))}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  cursor={{ fill: "var(--muted)", opacity: 0.6 }}
                  formatter={(value, name) => [formatMoney(Number(value)), String(name)]}
                />
                <Bar dataKey="totalNet" fill="var(--chart-3)" maxBarSize={36} radius={[3, 3, 0, 0]}>
                  <LabelList
                    dataKey="totalNet"
                    position="top"
                    formatter={(value) => compactKs(Number(value))}
                    style={{ fill: "var(--foreground)", fontSize: 10 }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-3">
            {payrollPeriods.map((p) => (
              <li key={p.name} className="flex min-w-0 items-center justify-between gap-2 text-xs">
                <span className="truncate font-medium">{p.name}</span>
                <span className="shrink-0 text-muted-foreground">
                  {t("reports.paid")} {p.paid}/{p.count}
                </span>
              </li>
            ))}
          </ul>
        </ChartCard>
      </div>

      {/* 7. Turnover — three stat cards */}
      {turnover.loading ? (
        <div className="grid gap-4 sm:grid-cols-3" aria-hidden="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label={t("reports.headcountNow")}
            value={turnover.data ? String(turnover.data.headcount) : "—"}
            sub={t("reports.employees")}
            icon={Users}
          />
          <StatCard
            label={t("reports.joinedThisYear")}
            value={turnover.data ? String(turnover.data.joinedThisYear) : "—"}
            sub={turnover.data ? String(turnover.data.currentYear) : undefined}
            icon={UserPlus}
          />
          <StatCard
            label={t("reports.leftThisYear")}
            value={turnover.data ? String(turnover.data.leftThisYear) : "—"}
            sub={turnover.data ? String(turnover.data.currentYear) : undefined}
            icon={UserMinus}
          />
        </div>
      )}
    </div>
  );
}
