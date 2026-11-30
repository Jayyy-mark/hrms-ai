"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

// Chart palette from the design system (magenta → grey), via CSS variables so
// light/dark themes both work. Cycled when there are more slices than colors.
const PIE_COLORS = [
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

export type PieSlice = { name: string; count: number };
export type TrendPoint = { date: string; present: number; late: number; absent: number };

/** Donut chart of employees per department with a center total + legend below. */
export function DepartmentDonutChart({ data }: { data: PieSlice[] }) {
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
                <Cell key={entry.name} fill={PIE_COLORS[index % PIE_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value, name) => [
                `${value} employee${Number(value) === 1 ? "" : "s"}`,
                String(name),
              ]}
            />
          </PieChart>
        </ResponsiveContainer>
        {/* Center total label */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tracking-tight">{total}</span>
          <span className="text-xs text-muted-foreground">Employees</span>
        </div>
      </div>

      {/* Legend below the chart */}
      <ul className="mt-4 grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
        {data.map((d, index) => (
          <li key={d.name} className="flex min-w-0 items-center gap-2 text-sm">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: PIE_COLORS[index % PIE_COLORS.length] }}
              aria-hidden="true"
            />
            <span className="truncate" title={d.name}>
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

/** Stacked bar chart: present / late / absent headcount over the last 14 days. */
export function AttendanceTrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis
            dataKey="date"
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={14}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
          <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={8} />
          <Bar dataKey="present" name="Present" stackId="day" fill="var(--chart-1)" maxBarSize={18} />
          <Bar dataKey="late" name="Late" stackId="day" fill="var(--chart-3)" maxBarSize={18} />
          <Bar
            dataKey="absent"
            name="Absent"
            stackId="day"
            fill="var(--chart-4)"
            maxBarSize={18}
            radius={[3, 3, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
