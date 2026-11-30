import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { canView, collectCompanySubtreeIds, getAccessContext, resolveCompanyScope } from "@/lib/guard";
import {
  yangonMidnightUtc,
  yangonNow,
  yangonTodayMidnightUtc,
  yangonDateString,
} from "@/lib/yangon-time";

type DeptSlice = { name: string; count: number };
type TrendPoint = { date: string; present: number; late: number; absent: number };
type LeaveSlice = { name: string; days: number };
type HolidayItem = { name: string; nameMy: string | null; date: string };
type HireItem = {
  id: string;
  name: string;
  nameMy: string | null;
  position: string;
  department: string;
  joinDate: string;
};
type ActivityItem = { action: string; entity: string; userName: string | null; createdAt: string };

type DashboardPayload = {
  totals: {
    totalEmployees: number;
    activeEmployees: number;
    totalDepartments: number;
    newThisMonth: number;
    monthlyPayrollBase: number;
  };
  attendanceToday: {
    present: number;
    late: number;
    absent: number;
    onLeave: number;
    notCheckedIn: number;
  };
  pendingLeaves: number;
  departmentDistribution: DeptSlice[];
  attendanceTrend: TrendPoint[];
  leaveTypeDistribution: LeaveSlice[];
  upcomingHolidays: HolidayItem[];
  recentHires: HireItem[];
  recentActivities: ActivityItem[];
};

// Zeroed fallback so the endpoint never throws, even on empty DB or transient errors.
function emptyPayload(): DashboardPayload {
  return {
    totals: { totalEmployees: 0, activeEmployees: 0, totalDepartments: 0, newThisMonth: 0, monthlyPayrollBase: 0 },
    attendanceToday: { present: 0, late: 0, absent: 0, onLeave: 0, notCheckedIn: 0 },
    pendingLeaves: 0,
    departmentDistribution: [],
    attendanceTrend: [],
    leaveTypeDistribution: [],
    upcomingHolidays: [],
    recentHires: [],
    recentActivities: [],
  };
}

export async function GET(req: NextRequest) {
  const ctx = await getAccessContext();
  if (!ctx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const requestedCompanyId =
      req.nextUrl.searchParams.get("companyId") ?? req.headers.get("x-company-scope");
    const scope = await resolveCompanyScope(ctx, requestedCompanyId);
    const companyIds = scope.companyId ? await collectCompanySubtreeIds(scope.companyId) : null;

    const canSeeAudit = canView(ctx, "auditLogs");
    const canSeePayroll = canView(ctx, "payroll");
    const canSeeEmployees = canView(ctx, "employees");

    // Scope filters: SUPER_ADMIN / ADMIN by company subtree; non-employee-viewers by own department/self
    const empFilter = companyIds
      ? { isDeleted: false, department: { companyId: { in: companyIds } } }
      : { isDeleted: false };
    const deptFilter = companyIds ? { companyId: { in: companyIds } } : {};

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
    const yearStart = new Date(Date.UTC(yNow.getFullYear(), 0, 1) - YANGON_OFFSET);
    const nextYearStart = new Date(Date.UTC(yNow.getFullYear() + 1, 0, 1) - YANGON_OFFSET);

    const [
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
      leaveGroups,
      leaveTypeRows,
      upcomingHolidays,
      hireRows,
      activityRows,
    ] = await Promise.all([
      // totals
      db.employee.count({ where: empFilter }),
      db.employee.count({ where: { ...empFilter, status: "ACTIVE" } }),
      db.department.count({ where: deptFilter }),
      db.employee.count({
        where: { ...empFilter, joinDate: { gte: monthStart, lt: nextMonthStart } },
      }),
      // Only expose payroll base spend to roles with payroll:view permission
      canSeePayroll
        ? db.employee.aggregate({
            _sum: { baseSalary: true },
            where: { ...empFilter, status: "ACTIVE" },
          })
        : Promise.resolve({ _sum: { baseSalary: 0 } }),
      // attendance today, grouped by status
      db.attendance.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: {
          date: { gte: dayStart, lt: dayEnd },
          ...(companyIds ? { employee: { department: { companyId: { in: companyIds } } } } : {}),
        },
      }),
      // pending leaves
      db.leaveRequest.count({
        where: {
          status: "PENDING",
          ...(companyIds ? { employee: { department: { companyId: { in: companyIds } } } } : {}),
        },
      }),
      // department distribution (top 8 by non-deleted employee count)
      db.employee.groupBy({
        by: ["departmentId"],
        _count: { _all: true },
        where: { ...empFilter, departmentId: { not: null } },
        orderBy: { _count: { departmentId: "desc" } },
        take: 8,
      }),
      db.department.findMany({ where: deptFilter, select: { id: true, name: true } }),
      // attendance rows for the last 14 days (bucketed by local calendar day below)
      db.attendance.findMany({
        where: {
          date: { gte: trendStart, lt: dayEnd },
          ...(companyIds ? { employee: { department: { companyId: { in: companyIds } } } } : {}),
        },
        select: { date: true, status: true },
      }),
      // approved leave days this year grouped by type
      db.leaveRequest.groupBy({
        by: ["leaveTypeId"],
        _sum: { days: true },
        where: {
          status: "APPROVED",
          startDate: { gte: yearStart, lt: nextYearStart },
          ...(companyIds ? { employee: { department: { companyId: { in: companyIds } } } } : {}),
        },
      }),
      db.leaveType.findMany({ select: { id: true, name: true } }),
      // next 3 holidays
      db.holiday.findMany({
        where: { isActive: true, date: { gte: dayStart } },
        orderBy: { date: "asc" },
        take: 3,
        select: { name: true, nameMy: true, date: true },
      }),
      // last 5 hires by joinDate (only if permitted to view employees)
      canSeeEmployees
        ? db.employee.findMany({
            where: empFilter,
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
          })
        : Promise.resolve([]),
      // last 8 audit logs (auditLogs:view only)
      canSeeAudit
        ? db.auditLog.findMany({
            where: companyIds ? { companyId: { in: companyIds } } : {},
            orderBy: { createdAt: "desc" },
            take: 8,
            select: { action: true, entity: true, userName: true, createdAt: true },
          })
        : Promise.resolve([]),
    ]);

    // ── attendance today ──
    const countByStatus = (status: string) =>
      attendanceGroups.find((g) => g.status === status)?._count._all ?? 0;
    // HALF_DAY counts as having attended.
    const present = countByStatus("PRESENT") + countByStatus("HALF_DAY");
    const late = countByStatus("LATE");
    const absent = countByStatus("ABSENT");
    const onLeave = countByStatus("ON_LEAVE");
    const totalRecordsToday = attendanceGroups.reduce((sum, g) => sum + g._count._all, 0);
    const notCheckedIn = Math.max(0, activeEmployees - totalRecordsToday);

    // ── department distribution ──
    const deptNameById = new Map(deptRows.map((d) => [d.id, d.name]));
    const departmentDistribution: DeptSlice[] = deptGroups.map((g) => ({
      name: deptNameById.get(g.departmentId ?? "") ?? "Unknown",
      count: g._count._all,
    }));

    // ── attendance trend (last 14 Yangon calendar days) ──
    const yangonDayLabel = (midnight: Date) => {
      const [y, m, d] = yangonDateString(midnight).split("-").map(Number);
      return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      });
    };
    const trendMap = new Map<number, TrendPoint>();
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
    const attendanceTrend: TrendPoint[] = Array.from(trendMap.values());

    // ── leave type distribution ──
    const typeNameById = new Map(leaveTypeRows.map((t) => [t.id, t.name]));
    const leaveTypeDistribution: LeaveSlice[] = leaveGroups
      .map((g) => ({
        name: typeNameById.get(g.leaveTypeId) ?? "Unknown",
        days: g._sum.days ?? 0,
      }))
      .sort((a, b) => b.days - a.days);

    // ── upcoming holidays ──
    const holidays: HolidayItem[] = upcomingHolidays.map((h) => ({
      name: h.name,
      nameMy: h.nameMy ?? null,
      date: h.date.toISOString(),
    }));

    // ── recent hires ──
    const recentHires: HireItem[] = hireRows.map((e) => ({
      id: e.id,
      name: `${e.firstName} ${e.lastName}`.trim(),
      nameMy: e.fullNameMy ?? null,
      position: e.position?.title ?? "—",
      department: e.department?.name ?? "—",
      joinDate: e.joinDate.toISOString(),
    }));

    // ── recent activity (auditLogs:view only) ──
    const recentActivities: ActivityItem[] = canSeeAudit
      ? activityRows.map((a) => ({
          action: a.action,
          entity: a.entity,
          userName: a.userName ?? null,
          createdAt: a.createdAt.toISOString(),
        }))
      : [];

    const payload: DashboardPayload = {
      totals: {
        totalEmployees,
        activeEmployees,
        totalDepartments,
        newThisMonth,
        monthlyPayrollBase: payrollAgg._sum.baseSalary ?? 0,
      },
      attendanceToday: { present, late, absent, onLeave, notCheckedIn },
      pendingLeaves,
      departmentDistribution,
      attendanceTrend,
      leaveTypeDistribution,
      upcomingHolidays: holidays,
      recentHires,
      recentActivities,
    };

    return NextResponse.json(payload);
  } catch (e) {
    console.error("dashboard aggregate failed", e);
    return NextResponse.json(emptyPayload());
  }
}
