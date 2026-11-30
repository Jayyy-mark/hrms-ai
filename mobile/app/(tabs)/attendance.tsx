import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  FilePlus2,
  Palmtree,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  XCircle,
  BarChart3,
} from "lucide-react-native";
import {
  CurvedHeader,
  Card,
  StatusChip,
  PrimaryButton,
  SectionHeader,
  StatTile,
  EmptyState,
  SkeletonCard,
  FormField,
  BottomSheetModal,
} from "@/components/ui";
import { colors, statusStyles, type StatusKey } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import { apiFetch } from "@/lib/api";
import { syncAppSession } from "@/lib/sync";
import { useMobileRealtime } from "@/lib/realtime";
import {
  countBusinessDays,
  expandDateRange,
  formatDateDisplay,
  formatMonthYear,
  formatYangonHM,
  toYangonDateKey,
} from "@/lib/format";
import { useTranslation } from "@/store/settings-store";

type AttendanceRow = {
  id: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  status: string; // PRESENT | LATE | HALF_DAY | ABSENT | ON_LEAVE | HOLIDAY
  workHours: number;
  overtimeHours: number;
  lateMinutes: number;
  note: string | null;
  isCorrected: boolean;
};

type HolidayRow = {
  id: string;
  name: string;
  nameMy: string | null;
  date: string;
  isActive: boolean;
};

type LeaveTypeInfo = {
  id: string;
  name: string;
  nameMy: string | null;
  color: string;
  defaultDays?: number;
  isPaid?: boolean;
};

type LeaveBalanceRow = {
  id: string;
  leaveType: LeaveTypeInfo;
  entitledDays: number;
  usedDays: number;
  remaining: number;
};

type LeaveRequestRow = {
  id: string;
  leaveTypeId: string;
  leaveType: LeaveTypeInfo;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: string; // PENDING | APPROVED | REJECTED | CANCELLED
  reviewedBy: { id: string; name: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function shiftYmd(ymd: string, deltaDays: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  const next = new Date(d.getTime() + deltaDays * 86400000);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

export default function AttendanceScreen() {
  const { t, bi, lang } = useTranslation();

  const todayKey = useMemo(() => toYangonDateKey(new Date()), []);
  const initialYear = useMemo(
    () => Number(todayKey.slice(0, 4)) || new Date().getFullYear(),
    [todayKey]
  );
  const initialMonth0 = useMemo(
    () => (Number(todayKey.slice(5, 7)) || new Date().getMonth() + 1) - 1,
    [todayKey]
  );

  const [year, setYear] = useState(initialYear);
  const [month0, setMonth0] = useState(initialMonth0);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  const [attendances, setAttendances] = useState<AttendanceRow[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRow[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Leave Request Modal state
  const [leaveModalVisible, setLeaveModalVisible] = useState(false);
  const [selectedLeaveTypeId, setSelectedLeaveTypeId] = useState<string>("");
  const [startDateInput, setStartDateInput] = useState<string>(todayKey);
  const [endDateInput, setEndDateInput] = useState<string>(todayKey);
  const [leaveReason, setLeaveReason] = useState<string>("");
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const monthRange = useMemo(() => {
    const firstDay = `${year}-${pad2(month0 + 1)}-01`;
    const lastDayNum = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
    const lastDay = `${year}-${pad2(month0 + 1)}-${pad2(lastDayNum)}`;
    return { firstDay, lastDay, lastDayNum };
  }, [year, month0]);

  const loadMonthData = useCallback(async () => {
    try {
      const [attRes, holRes, balRes, reqRes] = await Promise.all([
        apiFetch<{ records: AttendanceRow[] }>(
          `/api/attendance?mine=1&from=${monthRange.firstDay}&to=${monthRange.lastDay}&pageSize=100`
        ),
        apiFetch<{ holidays: HolidayRow[] }>(
          `/api/holidays?from=${monthRange.firstDay}&to=${monthRange.lastDay}`
        ),
        apiFetch<{ balances: LeaveBalanceRow[] }>("/api/leave/balances"),
        apiFetch<{ requests: LeaveRequestRow[] }>("/api/leave/requests?mine=1&pageSize=50"),
      ]);

      setAttendances(attRes?.records ?? []);
      setHolidays(holRes?.holidays ?? []);
      const loadedBalances = balRes?.balances ?? [];
      setBalances(loadedBalances);
      setLeaveRequests(reqRes?.requests ?? []);

      if (loadedBalances.length > 0 && !selectedLeaveTypeId) {
        setSelectedLeaveTypeId(loadedBalances[0].leaveType.id);
      }
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to load attendance data",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [monthRange.firstDay, monthRange.lastDay, selectedLeaveTypeId]);

  useEffect(() => {
    setLoading(true);
    loadMonthData();
  }, [loadMonthData]);

  useFocusEffect(
    useCallback(() => {
      loadMonthData();
    }, [loadMonthData])
  );

  useMobileRealtime("leave_request", loadMonthData);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRow>();
    for (const row of attendances) {
      const k = toYangonDateKey(row.date);
      if (k) map.set(k, row);
    }
    return map;
  }, [attendances]);

  const holidayByDate = useMemo(() => {
    const map = new Map<string, HolidayRow>();
    for (const h of holidays) {
      const k = toYangonDateKey(h.date);
      if (k) map.set(k, h);
    }
    return map;
  }, [holidays]);

  const leavesByDate = useMemo(() => {
    const map = new Map<string, LeaveRequestRow[]>();
    for (const req of leaveRequests) {
      if (req.status === "CANCELLED") continue;
      const dates = expandDateRange(req.startDate, req.endDate);
      for (const dKey of dates) {
        const list = map.get(dKey) ?? [];
        list.push(req);
        map.set(dKey, list);
      }
    }
    return map;
  }, [leaveRequests]);

  const monthSummary = useMemo(() => {
    let present = 0;
    let late = 0;
    let halfDay = 0;
    let absent = 0;
    let leaveDaysCount = 0;
    let totalHours = 0;

    for (const att of attendances) {
      totalHours += att.workHours || 0;
      if (att.status === "PRESENT") present += 1;
      else if (att.status === "LATE") late += 1;
      else if (att.status === "HALF_DAY") halfDay += 1;
      else if (att.status === "ABSENT") absent += 1;
      else if (att.status === "ON_LEAVE") leaveDaysCount += 1;
    }

    for (let d = 1; d <= monthRange.lastDayNum; d++) {
      const key = `${year}-${pad2(month0 + 1)}-${pad2(d)}`;
      const att = attendanceByDate.get(key);
      const dayLeaves = leavesByDate.get(key) ?? [];
      const hasApprovedLeave = dayLeaves.some((l) => l.status === "APPROVED");
      if (hasApprovedLeave && att?.status !== "ON_LEAVE") {
        leaveDaysCount += 1;
      }
    }

    return {
      present,
      late,
      halfDay,
      absent,
      leaveDays: leaveDaysCount,
      holidays: holidays.length,
      totalHours: Math.round(totalHours * 10) / 10,
    };
  }, [
    attendances,
    holidays.length,
    monthRange.lastDayNum,
    year,
    month0,
    attendanceByDate,
    leavesByDate,
  ]);

  const calendarWeeks = useMemo(() => {
    const firstDowUtc = new Date(Date.UTC(year, month0, 1)).getUTCDay();
    const leadingBlanks = (firstDowUtc + 6) % 7;
    const flatCells: Array<{ key: string; dayNum: number | null }> = [];

    for (let i = 0; i < leadingBlanks; i++) {
      flatCells.push({ key: `blank-lead-${i}`, dayNum: null });
    }
    for (let d = 1; d <= monthRange.lastDayNum; d++) {
      const dateKey = `${year}-${pad2(month0 + 1)}-${pad2(d)}`;
      flatCells.push({ key: dateKey, dayNum: d });
    }
    while (flatCells.length % 7 !== 0) {
      flatCells.push({ key: `blank-trail-${flatCells.length}`, dayNum: null });
    }

    const weeks: Array<Array<{ key: string; dayNum: number | null }>> = [];
    for (let i = 0; i < flatCells.length; i += 7) {
      weeks.push(flatCells.slice(i, i + 7));
    }
    return weeks;
  }, [year, month0, monthRange.lastDayNum]);

  const selectedDayInfo = useMemo(() => {
    const att = attendanceByDate.get(selectedDate) ?? null;
    const hol = holidayByDate.get(selectedDate) ?? null;
    const dayLeaves = leavesByDate.get(selectedDate) ?? [];
    const dObj = new Date(`${selectedDate}T00:00:00.000Z`);
    const dow = dObj.getUTCDay();
    const isWeekend = dow === 0 || dow === 6;
    return { att, hol, dayLeaves, isWeekend };
  }, [selectedDate, attendanceByDate, holidayByDate, leavesByDate]);

  const handlePrevMonth = () => {
    if (month0 === 0) {
      setYear((y) => y - 1);
      setMonth0(11);
      setSelectedDate(`${year - 1}-12-01`);
    } else {
      const nextM = month0 - 1;
      setMonth0(nextM);
      setSelectedDate(`${year}-${pad2(nextM + 1)}-01`);
    }
  };

  const handleNextMonth = () => {
    if (month0 === 11) {
      setYear((y) => y + 1);
      setMonth0(0);
      setSelectedDate(`${year + 1}-01-01`);
    } else {
      const nextM = month0 + 1;
      setMonth0(nextM);
      setSelectedDate(`${year}-${pad2(nextM + 1)}-01`);
    }
  };

  const openLeaveModalForDate = (dateKey: string) => {
    setStartDateInput(dateKey);
    setEndDateInput(dateKey);
    setLeaveReason("");
    if (balances.length > 0 && !selectedLeaveTypeId) {
      setSelectedLeaveTypeId(balances[0].leaveType.id);
    }
    setLeaveModalVisible(true);
  };

  const requestedBusinessDays = useMemo(
    () => countBusinessDays(startDateInput, endDateInput),
    [startDateInput, endDateInput]
  );

  const handleSubmitLeaveRequest = async () => {
    if (!selectedLeaveTypeId) {
      setBanner({ type: "err", message: "Please select a leave type." });
      return;
    }
    if (requestedBusinessDays <= 0) {
      setBanner({
        type: "err",
        message: "Selected date range must include at least 1 business day (Mon–Fri).",
      });
      return;
    }
    if (leaveReason.trim().length < 5) {
      setBanner({ type: "err", message: "Reason must be at least 5 characters." });
      return;
    }

    setSubmittingLeave(true);
    setBanner(null);
    try {
      await apiFetch("/api/leave/requests", {
        method: "POST",
        body: {
          leaveTypeId: selectedLeaveTypeId,
          startDate: startDateInput,
          endDate: endDateInput,
          reason: leaveReason.trim(),
        },
      });
      setLeaveModalVisible(false);
      setLeaveReason("");
      await loadMonthData();
      setBanner({
        type: "ok",
        message: `Leave request (${requestedBusinessDays}d) submitted for approval!`,
      });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to submit leave request",
      });
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleCancelLeave = async (id: string) => {
    setCancellingId(id);
    setBanner(null);
    try {
      await apiFetch(`/api/leave/requests/${id}`, {
        method: "PUT",
        body: { action: "CANCEL" },
      });
      await loadMonthData();
      setBanner({ type: "ok", message: "Leave request cancelled." });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Could not cancel leave request",
      });
    } finally {
      setCancellingId(null);
    }
  };

  const chartBars = useMemo(() => {
    const sorted = [...attendances]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
    return sorted.map((r) => {
      const k = toYangonDateKey(r.date);
      const dayLabel = k ? k.slice(8, 10) : "--";
      return {
        key: r.id,
        label: dayLabel,
        hours: r.workHours || 0,
        status: r.status,
      };
    });
  }, [attendances]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        alwaysBounceVertical
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              setBanner(null);
              await Promise.all([loadMonthData(), syncAppSession()]);
            }}
            tintColor={colors.primary}
            colors={[colors.primary, colors.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader
          title={t("attendance.title")}
          bottomSpacing={18}
          rightSlot={
            <Pressable
              style={({ pressed }) => [
                styles.headerActionBtn,
                pressed && { opacity: 0.85 },
              ]}
              onPress={() => openLeaveModalForDate(selectedDate)}
              accessibilityRole="button"
              accessibilityLabel={t("attendance.requestLeave")}
              hitSlop={4}
            >
              <FilePlus2 size={15} color={colors.textOnPrimary} />
              <Text
                style={[
                  styles.headerActionText,
                  { lineHeight: lineHeightFor(lang, 12) },
                ]}
                numberOfLines={1}
              >
                {t("attendance.requestLeave")}
              </Text>
            </Pressable>
          }
        />

        <View style={styles.pageBody}>
          {banner ? (
            <View
              style={[
                styles.bannerBox,
                banner.type === "ok" ? styles.bannerOk : styles.bannerErr,
              ]}
            >
              {banner.type === "ok" ? (
                <CheckCircle2 size={18} color={colors.success} />
              ) : (
                <AlertCircle size={18} color={colors.danger} />
              )}
              <Text
                style={[
                  styles.bannerText,
                  {
                    color: banner.type === "ok" ? colors.success : colors.danger,
                    lineHeight: lineHeightFor(lang, 13),
                  },
                ]}
              >
                {banner.message}
              </Text>
            </View>
          ) : null}

          {/* Month Switcher, Summary Strip & Interactive Calendar */}
          <Card style={styles.sectionCard}>
            <View style={styles.monthNavRow}>
              <Pressable
                style={({ pressed }) => [styles.monthNavBtn, pressed && { opacity: 0.7 }]}
                onPress={handlePrevMonth}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
              >
                <ChevronLeft size={20} color={colors.primary} />
              </Pressable>

              <View style={styles.monthTitleWrap}>
                <CalendarIcon size={17} color={colors.primary} />
                <Text
                  style={[
                    styles.monthTitleText,
                    { lineHeight: lineHeightFor(lang, 17) },
                  ]}
                >
                  {formatMonthYear(year, month0)}
                </Text>
              </View>

              <Pressable
                style={({ pressed }) => [styles.monthNavBtn, pressed && { opacity: 0.7 }]}
                onPress={handleNextMonth}
                accessibilityRole="button"
                accessibilityLabel="Next month"
              >
                <ChevronRight size={20} color={colors.primary} />
              </Pressable>
            </View>

            {/* Monthly Stat Summary (2 rows of 3 equal pills) */}
            <View style={styles.statsSection}>
              <View style={styles.statsRow}>
                <View style={[styles.statPill, { backgroundColor: statusStyles.PRESENT.bg }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: statusStyles.PRESENT.fg, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.present}
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.present")}
                  </Text>
                </View>

                <View style={[styles.statPill, { backgroundColor: statusStyles.LATE.bg }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: statusStyles.LATE.fg, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.late}
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.late")}
                  </Text>
                </View>

                <View style={[styles.statPill, { backgroundColor: statusStyles.ON_LEAVE.bg }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: statusStyles.ON_LEAVE.fg, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.leaveDays}
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.onLeave")}
                  </Text>
                </View>
              </View>

              <View style={styles.statsRow}>
                <View style={[styles.statPill, { backgroundColor: statusStyles.HOLIDAY.bg }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: statusStyles.HOLIDAY.fg, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.holidays}
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.holiday")}
                  </Text>
                </View>

                <View style={[styles.statPill, { backgroundColor: statusStyles.ABSENT.bg }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: statusStyles.ABSENT.fg, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.absent}
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.absent")}
                  </Text>
                </View>

                <View style={[styles.statPill, { backgroundColor: colors.accentSoft }]}>
                  <Text
                    style={[
                      styles.statCount,
                      { color: colors.primary, lineHeight: lineHeightFor(lang, 18) },
                    ]}
                  >
                    {monthSummary.totalHours}h
                  </Text>
                  <Text
                    style={[styles.statLabel, { lineHeight: lineHeightFor(lang, 11) }]}
                    numberOfLines={1}
                  >
                    {t("attendance.workHours")}
                  </Text>
                </View>
              </View>
            </View>

            {/* Interactive Monthly Calendar Grid (Explicit 7-column rows) */}
            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((day, idx) => (
                <Text
                  key={day}
                  style={[
                    styles.weekdayLabel,
                    idx >= 5 && { color: colors.accent },
                  ]}
                >
                  {day}
                </Text>
              ))}
            </View>

            {loading ? (
              <View style={styles.calendarLoading}>
                <SkeletonCard />
              </View>
            ) : (
              <View style={styles.calendarGrid}>
                {calendarWeeks.map((week, wIdx) => (
                  <View key={`week-${wIdx}`} style={styles.weekRow}>
                    {week.map((cell) => {
                      if (cell.dayNum === null) {
                        return <View key={cell.key} style={styles.dayCellBlank} />;
                      }

                      const dateKey = cell.key;
                      const isSelected = dateKey === selectedDate;
                      const isToday = dateKey === todayKey;
                      const hol = holidayByDate.get(dateKey);
                      const dayLeaves = leavesByDate.get(dateKey) ?? [];
                      const att = attendanceByDate.get(dateKey);

                      let statusKey: StatusKey | null = null;
                      if (hol) {
                        statusKey = "HOLIDAY";
                      } else if (dayLeaves.length > 0) {
                        const approved = dayLeaves.some((l) => l.status === "APPROVED");
                        statusKey = approved ? "ON_LEAVE" : "PENDING";
                      } else if (att) {
                        const upper = att.status.toUpperCase() as StatusKey;
                        if (statusStyles[upper]) {
                          statusKey = upper;
                        }
                      }

                      const spec = statusKey ? statusStyles[statusKey] : null;
                      const cellBg = isSelected
                        ? colors.primary
                        : spec
                        ? spec.bg
                        : "transparent";

                      return (
                        <Pressable
                          key={dateKey}
                          style={({ pressed }) => [
                            styles.dayCell,
                            { backgroundColor: cellBg },
                            isToday && !isSelected && styles.dayCellToday,
                            pressed && { opacity: 0.78 },
                          ]}
                          onPress={() => setSelectedDate(dateKey)}
                          accessibilityRole="button"
                          accessibilityLabel={`${dateKey}${spec ? `, ${spec.label}` : ""}`}
                          accessibilityState={{ selected: isSelected }}
                        >
                          <Text
                            style={[
                              styles.dayNumberText,
                              isSelected && styles.dayNumberTextSelected,
                            ]}
                          >
                            {cell.dayNum}
                          </Text>
                          {spec ? (
                            <View style={styles.dayIndicatorRow}>
                              <View
                                style={[
                                  styles.dayDot,
                                  {
                                    backgroundColor: isSelected
                                      ? colors.accentSoft
                                      : spec.fg,
                                  },
                                ]}
                              />
                              <Text
                                style={[
                                  styles.dayShortCode,
                                  {
                                    color: isSelected
                                      ? colors.textOnPrimary
                                      : spec.fg,
                                  },
                                ]}
                              >
                                {spec.shortCode}
                              </Text>
                            </View>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            )}

            {/* Compact Legend */}
            <View style={styles.legendRow}>
              {(["PRESENT", "LATE", "ON_LEAVE", "HOLIDAY", "ABSENT"] as const).map((k) => {
                const spec = statusStyles[k];
                return (
                  <View key={k} style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: spec.fg }]} />
                    <Text style={styles.legendText}>
                      {spec.shortCode} · {spec.label}
                    </Text>
                  </View>
                );
              })}
            </View>
          </Card>

          {/* Selected Day Inspector */}
          <Card style={styles.sectionCard}>
            <View style={styles.dayDetailHeader}>
              <Text
                style={[
                  styles.dayDetailTitle,
                  { lineHeight: lineHeightFor(lang, 16) },
                ]}
              >
                {formatDateDisplay(selectedDate)}
              </Text>
              {selectedDayInfo.isWeekend ? (
                <View style={styles.weekendPill}>
                  <Text style={styles.weekendPillText}>Weekend</Text>
                </View>
              ) : null}
            </View>

            {/* 1. Holiday Description */}
            {selectedDayInfo.hol ? (
              <View style={[styles.detailBox, { backgroundColor: statusStyles.HOLIDAY.bg }]}>
                <View style={styles.detailTopRow}>
                  <View style={styles.detailTitleRow}>
                    <Sparkles size={16} color={statusStyles.HOLIDAY.fg} />
                    <Text
                      style={[
                        styles.detailBoxTitle,
                        {
                          color: statusStyles.HOLIDAY.fg,
                          lineHeight: lineHeightFor(lang, 14),
                        },
                      ]}
                    >
                      {bi(selectedDayInfo.hol.name, selectedDayInfo.hol.nameMy)}
                    </Text>
                  </View>
                  <StatusChip status="HOLIDAY" label={t("attendance.holiday")} compact />
                </View>
              </View>
            ) : null}

            {/* 2. Leave Details */}
            {selectedDayInfo.dayLeaves.map((lv) => (
              <View
                key={lv.id}
                style={[styles.detailBox, { backgroundColor: statusStyles.ON_LEAVE.bg }]}
              >
                <View style={styles.detailTopRow}>
                  <View style={styles.detailTitleRow}>
                    <Palmtree size={16} color={statusStyles.ON_LEAVE.fg} />
                    <Text
                      style={[
                        styles.detailBoxTitle,
                        {
                          color: statusStyles.ON_LEAVE.fg,
                          lineHeight: lineHeightFor(lang, 14),
                        },
                      ]}
                    >
                      {bi(lv.leaveType.name, lv.leaveType.nameMy)} · {lv.days}d
                    </Text>
                  </View>
                  <StatusChip status={lv.status} compact />
                </View>
                <Text
                  style={[
                    styles.detailBoxDesc,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  {lv.reason}
                </Text>
                <Text style={styles.detailBoxMeta}>
                  {formatDateDisplay(lv.startDate)} → {formatDateDisplay(lv.endDate)}
                </Text>
                {lv.reviewNote ? (
                  <Text
                    style={[
                      styles.detailBoxMeta,
                      { lineHeight: lineHeightFor(lang, 12) },
                    ]}
                  >
                    Note: {lv.reviewNote}
                  </Text>
                ) : null}
              </View>
            ))}

            {/* 3. Attendance Status & Punches */}
            {selectedDayInfo.att ? (
              <View style={styles.attendanceDetailBox}>
                <View style={styles.detailTopRow}>
                  <View style={styles.detailTitleRow}>
                    <Clock size={16} color={colors.primary} />
                    <Text
                      style={[
                        styles.detailBoxTitle,
                        { lineHeight: lineHeightFor(lang, 14) },
                      ]}
                    >
                      {t("tabs.attendance")}
                    </Text>
                  </View>
                  <StatusChip status={selectedDayInfo.att.status} compact />
                </View>

                <View style={styles.punchGrid}>
                  <View style={styles.punchCell}>
                    <Text style={styles.punchLabel}>In</Text>
                    <Text style={styles.punchValue}>
                      {formatYangonHM(selectedDayInfo.att.checkIn)}
                    </Text>
                  </View>
                  <View style={styles.punchCell}>
                    <Text style={styles.punchLabel}>Out</Text>
                    <Text style={styles.punchValue}>
                      {formatYangonHM(selectedDayInfo.att.checkOut)}
                    </Text>
                  </View>
                  <View style={styles.punchCell}>
                    <Text style={styles.punchLabel}>Hours</Text>
                    <Text style={styles.punchValue}>{selectedDayInfo.att.workHours}h</Text>
                  </View>
                  <View style={styles.punchCell}>
                    <Text style={styles.punchLabel}>Late / OT</Text>
                    <Text style={styles.punchValue}>
                      {selectedDayInfo.att.lateMinutes > 0
                        ? `${selectedDayInfo.att.lateMinutes}m late`
                        : `${selectedDayInfo.att.overtimeHours}h OT`}
                    </Text>
                  </View>
                </View>

                {selectedDayInfo.att.note ? (
                  <Text
                    style={[
                      styles.detailBoxMeta,
                      { lineHeight: lineHeightFor(lang, 12) },
                    ]}
                  >
                    {selectedDayInfo.att.note}
                  </Text>
                ) : null}
              </View>
            ) : !selectedDayInfo.hol && selectedDayInfo.dayLeaves.length === 0 ? (
              <View style={styles.emptyDayBox}>
                <Text
                  style={[
                    styles.emptyDayText,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  {selectedDayInfo.isWeekend ? "Weekend" : "No record for this date"}
                </Text>
              </View>
            ) : null}
          </Card>

          {/* Working Hours Bar Chart */}
          {chartBars.length > 0 ? (
            <Card style={styles.sectionCard}>
              <View style={styles.chartHeaderRow}>
                <View style={styles.detailTitleRow}>
                  <BarChart3 size={18} color={colors.primary} />
                  <Text
                    style={[
                      styles.cardSectionTitle,
                      { lineHeight: lineHeightFor(lang, 16) },
                    ]}
                  >
                    {t("attendance.workHours")}
                  </Text>
                </View>
                <View style={styles.chartLegendRow}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                    <Text style={styles.legendText}>Full</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: colors.accent }]} />
                    <Text style={styles.legendText}>Half</Text>
                  </View>
                </View>
              </View>

              <View style={styles.barsRow}>
                {chartBars.map((bar) => {
                  const heightPct = Math.min(100, Math.max(12, (bar.hours / 9) * 100));
                  const isFull = bar.hours >= 7.5;
                  return (
                    <View key={bar.key} style={styles.barCol}>
                      <Text style={styles.barValueLabel}>{bar.hours}h</Text>
                      <View style={styles.barTrack}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              height: `${heightPct}%`,
                              backgroundColor: isFull ? colors.primary : colors.accent,
                            },
                          ]}
                        />
                      </View>
                      <Text style={styles.barDayLabel}>{bar.label}</Text>
                    </View>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {/* Leave Balances Horizontal Strip */}
          <View style={styles.sectionBlock}>
            <SectionHeader title={t("attendance.leaveBalances")} />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.balanceScroll}
            >
              {balances.map((b) => (
                <StatTile
                  key={b.id}
                  style={styles.balanceTile}
                  accentColor={b.leaveType.color || colors.primary}
                  value={`${b.remaining}d`}
                  valueColor={colors.primary}
                  label={bi(b.leaveType.name, b.leaveType.nameMy)}
                  sublabel={`${b.usedDays} / ${b.entitledDays} used`}
                />
              ))}
            </ScrollView>
          </View>

          {/* My Leave Requests List */}
          <View style={styles.sectionBlock}>
            <SectionHeader title={t("attendance.myLeaveRequests")} />

            {leaveRequests.length === 0 ? (
              <EmptyState
                icon={<Palmtree size={28} color={colors.textMuted} />}
                title="No leave requests yet"
                actionLabel={t("attendance.requestLeave")}
                onActionPress={() => openLeaveModalForDate(selectedDate)}
              />
            ) : (
              <View style={styles.leaveList}>
                {leaveRequests.slice(0, 10).map((req) => (
                  <Card key={req.id} style={styles.leaveReqCard}>
                    <View style={styles.leaveReqTop}>
                      <Text
                        style={[
                          styles.leaveReqType,
                          { lineHeight: lineHeightFor(lang, 14) },
                        ]}
                      >
                        {bi(req.leaveType.name, req.leaveType.nameMy)} · {req.days}d
                      </Text>
                      <StatusChip status={req.status} compact />
                    </View>

                    <Text style={styles.leaveReqDates}>
                      {formatDateDisplay(req.startDate)} → {formatDateDisplay(req.endDate)}
                    </Text>
                    <Text
                      style={[
                        styles.leaveReqReason,
                        { lineHeight: lineHeightFor(lang, 13) },
                      ]}
                    >
                      {req.reason}
                    </Text>

                    {req.reviewNote ? (
                      <Text
                        style={[
                          styles.leaveReqReview,
                          { lineHeight: lineHeightFor(lang, 12) },
                        ]}
                      >
                        Reviewer Note ({req.reviewedBy?.name ?? "HR"}): {req.reviewNote}
                      </Text>
                    ) : null}

                    {req.status === "PENDING" ? (
                      <View style={styles.leaveCancelWrap}>
                        <PrimaryButton
                          title={t("common.cancel")}
                          variant="danger"
                          loading={cancellingId === req.id}
                          onPress={() => handleCancelLeave(req.id)}
                          icon={<XCircle size={15} color={colors.danger} />}
                          style={styles.compactActionBtn}
                        />
                      </View>
                    ) : null}
                  </Card>
                ))}
              </View>
            )}
          </View>

          {/* Thumb-friendly Primary Request Leave Action */}
          <View style={styles.bottomCtaWrap}>
            <PrimaryButton
              title={t("attendance.requestLeave")}
              onPress={() => openLeaveModalForDate(selectedDate)}
              icon={<FilePlus2 size={18} color={colors.textOnPrimary} />}
            />
          </View>
        </View>
      </ScrollView>

      {/* Ask for Leave Request Bottom Sheet */}
      <BottomSheetModal
        visible={leaveModalVisible}
        onClose={() => setLeaveModalVisible(false)}
        title={t("attendance.requestLeave")}
      >
        <Text
          style={[
            styles.modalFieldLabel,
            { lineHeight: lineHeightFor(lang, 12.5) },
          ]}
        >
          Leave Type
        </Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.typeChipScroll}
        >
          {balances.map((b) => {
            const selected = selectedLeaveTypeId === b.leaveType.id;
            return (
              <Pressable
                key={b.leaveType.id}
                style={({ pressed }) => [
                  styles.typeChip,
                  selected && styles.typeChipSelected,
                  pressed && { opacity: 0.85 },
                ]}
                onPress={() => setSelectedLeaveTypeId(b.leaveType.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text
                  style={[
                    styles.typeChipText,
                    selected && styles.typeChipTextSelected,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  {bi(b.leaveType.name, b.leaveType.nameMy)} ({b.remaining}d)
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.dateInputRow}>
          <View style={styles.dateInputCol}>
            <Text style={styles.modalFieldLabel}>Start Date</Text>
            <View style={styles.stepperInputWrap}>
              <Pressable
                style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                onPress={() => setStartDateInput((d) => shiftYmd(d, -1))}
                accessibilityRole="button"
                accessibilityLabel="Previous start date"
              >
                <Text style={styles.stepBtnText}>-</Text>
              </Pressable>
              <TextInput
                style={styles.dateInput}
                value={startDateInput}
                onChangeText={setStartDateInput}
                placeholder="2026-11-15"
                placeholderTextColor={colors.textMuted}
              />
              <Pressable
                style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                onPress={() => {
                  const next = shiftYmd(startDateInput, 1);
                  setStartDateInput(next);
                  if (endDateInput < next) setEndDateInput(next);
                }}
                accessibilityRole="button"
                accessibilityLabel="Next start date"
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.dateInputCol}>
            <Text style={styles.modalFieldLabel}>End Date</Text>
            <View style={styles.stepperInputWrap}>
              <Pressable
                style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                onPress={() => setEndDateInput((d) => shiftYmd(d, -1))}
                accessibilityRole="button"
                accessibilityLabel="Previous end date"
              >
                <Text style={styles.stepBtnText}>-</Text>
              </Pressable>
              <TextInput
                style={styles.dateInput}
                value={endDateInput}
                onChangeText={setEndDateInput}
                placeholder="2026-11-15"
                placeholderTextColor={colors.textMuted}
              />
              <Pressable
                style={({ pressed }) => [styles.stepBtn, pressed && { opacity: 0.7 }]}
                onPress={() => setEndDateInput((d) => shiftYmd(d, 1))}
                accessibilityRole="button"
                accessibilityLabel="Next end date"
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.businessDaysBadge}>
          <Text
            style={[
              styles.businessDaysText,
              { lineHeight: lineHeightFor(lang, 13) },
            ]}
          >
            {requestedBusinessDays} business day(s)
          </Text>
        </View>

        <FormField
          label="Reason"
          value={leaveReason}
          onChangeText={setLeaveReason}
          placeholder="Reason for leave..."
          multiline
          numberOfLines={3}
          style={styles.reasonInput}
          containerStyle={styles.reasonFieldWrap}
        />

        <View style={styles.modalActions}>
          <PrimaryButton
            title={t("common.submit")}
            loading={submittingLeave}
            onPress={handleSubmitLeaveRequest}
          />
          <PrimaryButton
            title={t("common.cancel")}
            variant="secondary"
            onPress={() => setLeaveModalVisible(false)}
          />
        </View>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: spacing.xxl,
  },
  pageBody: {
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
    paddingHorizontal: spacing.lg,
  },
  headerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.pill,
  },
  headerActionText: {
    color: colors.textOnPrimary,
    fontSize: 12,
    fontFamily: fontFamily.bold,
  },
  bannerBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  bannerOk: {
    backgroundColor: colors.successBg,
  },
  bannerErr: {
    backgroundColor: colors.dangerBg,
  },
  bannerText: {
    flex: 1,
    fontSize: 13,
    fontFamily: fontFamily.semibold,
  },
  sectionCard: {
    marginTop: spacing.md,
  },
  sectionBlock: {
    marginTop: spacing.lg,
  },
  monthNavRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  monthNavBtn: {
    width: touch.min,
    height: touch.min,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  monthTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  monthTitleText: {
    fontSize: 17,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  statsSection: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  statsRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  statPill: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  statCount: {
    fontSize: 18,
    fontFamily: fontFamily.bold,
  },
  statLabel: {
    fontSize: 11,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginTop: 2,
  },
  weekdayRow: {
    flexDirection: "row",
    marginBottom: spacing.xs,
  },
  weekdayLabel: {
    flex: 1,
    textAlign: "center",
    fontSize: 11.5,
    fontFamily: fontFamily.semibold,
    color: colors.textMuted,
  },
  calendarLoading: {
    paddingVertical: spacing.md,
  },
  calendarGrid: {
    gap: 4,
  },
  weekRow: {
    flexDirection: "row",
    gap: 4,
  },
  dayCellBlank: {
    flex: 1,
    minHeight: 46,
  },
  dayCell: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  dayCellToday: {
    borderWidth: 2,
    borderColor: colors.primary,
  },
  dayNumberText: {
    fontSize: 13.5,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  dayNumberTextSelected: {
    color: colors.textOnPrimary,
    fontFamily: fontFamily.bold,
  },
  dayIndicatorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: 2,
  },
  dayDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  dayShortCode: {
    fontSize: 9,
    fontFamily: fontFamily.bold,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11.5,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
  },
  dayDetailHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  dayDetailTitle: {
    fontSize: 16,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  weekendPill: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  weekendPillText: {
    fontSize: 11.5,
    fontFamily: fontFamily.semibold,
    color: colors.primary,
  },
  detailBox: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  detailTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  detailTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  detailBoxTitle: {
    fontSize: 14,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    flexShrink: 1,
  },
  detailBoxDesc: {
    fontSize: 13,
    fontFamily: fontFamily.regular,
    color: colors.textPrimary,
    marginTop: spacing.xs,
  },
  detailBoxMeta: {
    fontSize: 12,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
    marginTop: 4,
  },
  attendanceDetailBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  punchGrid: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  punchCell: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: 6,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
  },
  punchLabel: {
    fontSize: 11,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
  },
  punchValue: {
    fontSize: 13,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    marginTop: 3,
  },
  emptyDayBox: {
    paddingVertical: spacing.lg,
    alignItems: "center",
  },
  emptyDayText: {
    fontSize: 13,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
  },
  chartHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },
  cardSectionTitle: {
    fontSize: 16,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  chartLegendRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  barsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.sm,
    height: 152,
    paddingTop: spacing.sm,
  },
  barCol: {
    flex: 1,
    alignItems: "center",
    height: "100%",
  },
  barValueLabel: {
    fontSize: 10.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  barTrack: {
    flex: 1,
    width: 22,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: {
    width: "100%",
    borderRadius: radius.sm,
  },
  barDayLabel: {
    fontSize: 11,
    fontFamily: fontFamily.semibold,
    color: colors.textMuted,
    marginTop: 6,
  },
  balanceScroll: {
    gap: spacing.sm,
    paddingBottom: 2,
  },
  balanceTile: {
    width: 144,
  },
  leaveList: {
    gap: spacing.sm,
  },
  leaveReqCard: {
    gap: 4,
  },
  leaveReqTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  leaveReqType: {
    fontSize: 14,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    flex: 1,
  },
  leaveReqDates: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.primary,
    marginTop: 2,
  },
  leaveReqReason: {
    fontSize: 13,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: 2,
  },
  leaveReqReview: {
    fontSize: 12,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
    marginTop: 4,
  },
  leaveCancelWrap: {
    marginTop: spacing.sm,
    alignItems: "flex-start",
  },
  compactActionBtn: {
    minHeight: 44,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  bottomCtaWrap: {
    marginTop: spacing.xl,
  },
  modalFieldLabel: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  typeChipScroll: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
  },
  typeChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  typeChipSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  typeChipText: {
    fontSize: 13,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  typeChipTextSelected: {
    color: colors.textOnPrimary,
  },
  dateInputRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  dateInputCol: {
    flex: 1,
  },
  stepperInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    overflow: "hidden",
    minHeight: touch.min,
  },
  stepBtn: {
    width: 38,
    height: touch.min,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
  },
  stepBtnText: {
    fontSize: 18,
    fontFamily: fontFamily.bold,
    color: colors.primary,
  },
  dateInput: {
    flex: 1,
    textAlign: "center",
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    paddingHorizontal: 4,
  },
  businessDaysBadge: {
    alignSelf: "flex-start",
    backgroundColor: colors.accentSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    marginBottom: spacing.md,
  },
  businessDaysText: {
    fontSize: 12.5,
    fontFamily: fontFamily.bold,
    color: colors.primary,
  },
  reasonFieldWrap: {
    marginBottom: spacing.lg,
  },
  reasonInput: {
    minHeight: 84,
    textAlignVertical: "top",
    paddingTop: spacing.sm,
  },
  modalActions: {
    gap: spacing.sm,
  },
});
