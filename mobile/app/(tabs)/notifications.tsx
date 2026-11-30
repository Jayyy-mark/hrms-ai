import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  AlertTriangle,
  Info,
  CarFront,
  Calendar,
  ExternalLink,
  MailOpen,
  ShieldCheck,
  ChevronRight,
} from "lucide-react-native";
import {
  CurvedHeader,
  Card,
  StatusChip,
  PrimaryButton,
  SectionHeader,
  EmptyState,
  SkeletonCard,
  BottomSheetModal,
} from "@/components/ui";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import { apiFetch } from "@/lib/api";
import { syncAppSession } from "@/lib/sync";
import { useMobileRealtime, useRealtimeStatus } from "@/lib/realtime";
import {
  resolveMobileNotificationRoute,
  setMobileNotificationsScreenOpen,
} from "@/lib/notification-manager";
import { formatDateDisplay, formatDateTimeDisplay, toYangonDateKey } from "@/lib/format";
import { useAuthStore } from "@/store/auth-store";
import { useTranslation } from "@/store/settings-store";

type NotificationItem = {
  id: string;
  title: string;
  body: string | null;
  type: string; // INFO | SUCCESS | WARNING | ERROR
  link: string | null;
  isRead: boolean;
  createdAt: string;
};

type NotificationDetailResponse = {
  notification: NotificationItem;
  source: {
    sourceType: "ASSET_REQUEST" | "LEAVE_REQUEST" | "ANNOUNCEMENT" | "SYSTEM";
    sourceModule: string;
    link: string | null;
    assetRequest: {
      id: string;
      requestNo: string;
      category: string;
      vehicleType: string | null;
      requestDate: string;
      startTime: string | null;
      returnTime: string | null;
      startLocation: string | null;
      endLocation: string | null;
      passengers: number | null;
      purpose: string;
      status: string;
      reviewNote: string | null;
      reviewedAt: string | null;
      reviewedBy: { id: string; name: string; email: string } | null;
      assignedAsset: {
        id: string;
        assetTag: string;
        name: string;
        category: string;
        subCategory: string | null;
        serialNo: string | null;
        status: string;
        condition: string;
      } | null;
      driver?: {
        id: string;
        name: string;
        nameMy: string | null;
        phone: string;
        licenseNo: string | null;
      } | null;
    } | null;
    leaveRequest: {
      id: string;
      startDate: string;
      endDate: string;
      days: number;
      reason: string;
      status: string;
      reviewNote: string | null;
      reviewedAt: string | null;
      leaveType: { id: string; name: string; nameMy: string | null; color: string };
      reviewedBy: { id: string; name: string; email: string } | null;
    } | null;
  };
};

function inferSourceBadge(item: NotificationItem): string {
  if (item.link?.includes("asset-requests") || /\(REQ-\d+\)/.test(item.title)) {
    return "Assets";
  }
  if (item.link?.includes("leave") || /leave/i.test(item.title)) {
    return "Leave";
  }
  if (item.link?.includes("announcements")) {
    return "Notice";
  }
  return "System";
}

function groupByDayLabel(items: NotificationItem[]): Array<{
  label: string;
  items: NotificationItem[];
}> {
  const now = new Date();
  const todayKey = toYangonDateKey(now);
  const yesterdayKey = toYangonDateKey(new Date(now.getTime() - 86400000));

  const buckets: Record<"Today" | "Yesterday" | "Earlier", NotificationItem[]> = {
    Today: [],
    Yesterday: [],
    Earlier: [],
  };

  for (const item of items) {
    const k = toYangonDateKey(item.createdAt);
    if (k === todayKey) buckets.Today.push(item);
    else if (k === yesterdayKey) buckets.Yesterday.push(item);
    else buckets.Earlier.push(item);
  }

  const sections: Array<{ label: string; items: NotificationItem[] }> = [];
  if (buckets.Today.length > 0) sections.push({ label: "Today", items: buckets.Today });
  if (buckets.Yesterday.length > 0)
    sections.push({ label: "Yesterday", items: buckets.Yesterday });
  if (buckets.Earlier.length > 0) sections.push({ label: "Earlier", items: buckets.Earlier });
  return sections;
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { t, bi, lang } = useTranslation();
  const setUnreadCount = useAuthStore((s) => s.setUnreadCount);
  const realtimeLive = useRealtimeStatus();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<"ALL" | "UNREAD">("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  // Detail modal state
  const [detailModalVisible, setDetailModalVisible] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailData, setDetailData] = useState<NotificationDetailResponse | null>(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiFetch<{
        notifications: NotificationItem[];
        unreadCount?: number;
      }>("/api/notifications?limit=50");
      const list = res?.notifications ?? [];
      setNotifications(list);
      const unread =
        typeof res?.unreadCount === "number"
          ? res.unreadCount
          : list.filter((n) => !n.isRead).length;
      setUnreadCount(unread);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setUnreadCount]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useFocusEffect(
    useCallback(() => {
      setMobileNotificationsScreenOpen(true);
      loadNotifications();
      return () => {
        setMobileNotificationsScreenOpen(false);
      };
    }, [loadNotifications])
  );

  useMobileRealtime("notification", loadNotifications);

  const filteredList = useMemo(() => {
    if (filter === "UNREAD") return notifications.filter((n) => !n.isRead);
    return notifications;
  }, [notifications, filter]);

  const groupedSections = useMemo(() => groupByDayLabel(filteredList), [filteredList]);

  const unreadTotal = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await apiFetch("/api/notifications", { method: "PUT" });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    } finally {
      setMarkingAll(false);
    }
  };

  const handleToggleSingleRead = async (item: NotificationItem, targetRead?: boolean) => {
    const nextRead = targetRead !== undefined ? targetRead : !item.isRead;
    try {
      const res = await apiFetch<{ notification: NotificationItem; unreadCount: number }>(
        `/api/notifications/${item.id}`,
        {
          method: "PATCH",
          body: { isRead: nextRead },
        }
      );
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: nextRead } : n))
      );
      if (typeof res?.unreadCount === "number") {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      // ignore
    }
  };

  const handleOpenNotification = async (item: NotificationItem) => {
    setDetailModalVisible(true);
    setLoadingDetail(true);
    setDetailData(null);

    if (!item.isRead) {
      handleToggleSingleRead(item, true);
    }

    try {
      const res = await apiFetch<NotificationDetailResponse>(`/api/notifications/${item.id}`);
      setDetailData(res);
    } catch {
      setDetailData({
        notification: { ...item, isRead: true },
        source: {
          sourceType: "SYSTEM",
          sourceModule: inferSourceBadge(item),
          link: item.link,
          assetRequest: null,
          leaveRequest: null,
        },
      });
    } finally {
      setLoadingDetail(false);
    }
  };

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
              await Promise.all([loadNotifications(), syncAppSession()]);
            }}
            tintColor={colors.primary}
            colors={[colors.primary, colors.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader
          title={t("notifications.title")}
          subtitle={unreadTotal > 0 ? `${unreadTotal} unread` : undefined}
          showNotificationBell={false}
          bottomSpacing={18}
          rightSlot={
            unreadTotal > 0 ? (
              <Pressable
                style={({ pressed }) => [
                  styles.markAllBtn,
                  pressed && { opacity: 0.85 },
                ]}
                onPress={handleMarkAllRead}
                disabled={markingAll}
                accessibilityRole="button"
                accessibilityLabel={t("notifications.markAllRead")}
                hitSlop={4}
              >
                <CheckCheck size={15} color={colors.textOnPrimary} />
                <Text
                  style={[
                    styles.markAllText,
                    { lineHeight: lineHeightFor(lang, 12) },
                  ]}
                >
                  {t("notifications.markAllRead")}
                </Text>
              </Pressable>
            ) : null
          }
        />

        <View style={styles.pageBody}>
          {/* Filter Row */}
          <View style={styles.filterRow}>
            <Pressable
              style={({ pressed }) => [
                styles.filterPill,
                filter === "ALL" && styles.filterPillActive,
                pressed && { opacity: 0.8 },
              ]}
              onPress={() => setFilter("ALL")}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === "ALL" }}
            >
              <Text
                style={[
                  styles.filterPillText,
                  filter === "ALL" && styles.filterPillTextActive,
                ]}
              >
                All ({notifications.length})
              </Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [
                styles.filterPill,
                filter === "UNREAD" && styles.filterPillActive,
                pressed && { opacity: 0.8 },
              ]}
              onPress={() => setFilter("UNREAD")}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === "UNREAD" }}
            >
              <Text
                style={[
                  styles.filterPillText,
                  filter === "UNREAD" && styles.filterPillTextActive,
                ]}
              >
                Unread ({unreadTotal})
              </Text>
            </Pressable>

            {realtimeLive ? (
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>Live</Text>
              </View>
            ) : null}
          </View>

          {loading ? (
            <View style={styles.listGap}>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : filteredList.length === 0 ? (
            <EmptyState
              style={styles.emptyWrap}
              icon={<Bell size={30} color={colors.textMuted} />}
              title="All Caught Up"
              description={
                filter === "UNREAD"
                  ? "No unread notifications."
                  : "You have no notifications yet."
              }
            />
          ) : (
            groupedSections.map((section) => (
              <View key={section.label} style={styles.sectionGroup}>
                <SectionHeader title={section.label} />
                <View style={styles.listGap}>
                  {section.items.map((item) => {
                    const sourceLabel = inferSourceBadge(item);
                    const isSuccess = item.type === "SUCCESS";
                    const isWarning = item.type === "WARNING" || item.type === "ERROR";

                    return (
                      <Card
                        key={item.id}
                        style={[
                          styles.notifCard,
                          !item.isRead && styles.notifCardUnread,
                        ]}
                      >
                        {/* Main Tap Area opens Source Details Bottom Sheet */}
                        <Pressable
                          style={({ pressed }) => [
                            styles.notifTopRow,
                            pressed && { opacity: 0.82 },
                          ]}
                          onPress={() => handleOpenNotification(item)}
                          accessibilityRole="button"
                          accessibilityLabel={item.title}
                        >
                          <View
                            style={[
                              styles.iconCircle,
                              {
                                backgroundColor: isSuccess
                                  ? colors.successBg
                                  : isWarning
                                  ? colors.warningBg
                                  : colors.primarySoft,
                              },
                            ]}
                          >
                            {isSuccess ? (
                              <CheckCircle2 size={20} color={colors.success} />
                            ) : isWarning ? (
                              <AlertTriangle size={20} color={colors.warning} />
                            ) : (
                              <Info size={20} color={colors.primary} />
                            )}
                          </View>

                          <View style={styles.notifMainCol}>
                            <View style={styles.sourceTagRow}>
                              <View style={styles.sourcePill}>
                                <Text style={styles.sourcePillText}>{sourceLabel}</Text>
                              </View>
                              <View style={styles.sourceRightMeta}>
                                <Text style={styles.notifTime}>
                                  {formatDateTimeDisplay(item.createdAt)}
                                </Text>
                                {!item.isRead ? <View style={styles.unreadDot} /> : null}
                              </View>
                            </View>

                            <Text
                              style={[
                                styles.notifTitle,
                                { lineHeight: lineHeightFor(lang, 14.5) },
                              ]}
                              numberOfLines={2}
                            >
                              {item.title}
                            </Text>
                            {item.body ? (
                              <Text
                                style={[
                                  styles.notifBody,
                                  { lineHeight: lineHeightFor(lang, 13) },
                                ]}
                                numberOfLines={2}
                              >
                                {item.body}
                              </Text>
                            ) : null}
                          </View>
                        </Pressable>

                        {/* Compact Footer Controls */}
                        <View style={styles.notifFooterRow}>
                          <Pressable
                            style={({ pressed }) => [
                              styles.footerActionBtn,
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() => handleToggleSingleRead(item)}
                            accessibilityRole="button"
                            accessibilityLabel={item.isRead ? "Mark Unread" : "Mark Read"}
                          >
                            <MailOpen size={14} color={colors.primary} />
                            <Text style={styles.readToggleText}>
                              {item.isRead ? "Mark Unread" : "Mark Read"}
                            </Text>
                          </Pressable>

                          <Pressable
                            style={({ pressed }) => [
                              styles.footerActionBtn,
                              pressed && { opacity: 0.7 },
                            ]}
                            onPress={() => {
                              if (!item.isRead) {
                                void handleToggleSingleRead(item, true);
                              }
                              router.push(
                                resolveMobileNotificationRoute({
                                  link: item.link,
                                  title: item.title,
                                })
                              );
                            }}
                            accessibilityRole="button"
                            accessibilityLabel="Open source"
                          >
                            <Text style={styles.openSourceText}>Open</Text>
                            <ChevronRight size={15} color={colors.link} />
                          </Pressable>
                        </View>
                      </Card>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Notification Source & Detail Bottom Sheet */}
      <BottomSheetModal
        visible={detailModalVisible}
        onClose={() => setDetailModalVisible(false)}
        title={detailData?.source.sourceModule ?? t("notifications.title")}
        subtitle={
          detailData
            ? formatDateTimeDisplay(detailData.notification.createdAt)
            : undefined
        }
      >
        {loadingDetail || !detailData ? (
          <View style={styles.modalLoading}>
            <SkeletonCard />
          </View>
        ) : (
          <View style={styles.modalContent}>
            <Text
              style={[
                styles.modalTitle,
                { lineHeight: lineHeightFor(lang, 16) },
              ]}
            >
              {detailData.notification.title}
            </Text>
            {detailData.notification.body ? (
              <Text
                style={[
                  styles.modalBody,
                  { lineHeight: lineHeightFor(lang, 14) },
                ]}
              >
                {detailData.notification.body}
              </Text>
            ) : null}

            {/* Resolved Source Entity: Asset / Vehicle Request */}
            {detailData.source.assetRequest ? (
              <View style={styles.sourceDetailCard}>
                <View style={styles.sourceCardHeader}>
                  <View style={styles.sourceTitleWrap}>
                    <CarFront size={18} color={colors.primary} />
                    <Text style={styles.sourceCardTitle}>
                      {detailData.source.assetRequest.requestNo}
                    </Text>
                  </View>
                  <StatusChip status={detailData.source.assetRequest.status} compact />
                </View>

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Type</Text>
                  <Text style={styles.kvValue}>
                    {detailData.source.assetRequest.vehicleType ??
                      detailData.source.assetRequest.category}
                  </Text>
                </View>

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Trip Date & Time</Text>
                  <Text style={styles.kvValue}>
                    {formatDateDisplay(detailData.source.assetRequest.requestDate)}{" "}
                    {detailData.source.assetRequest.startTime
                      ? `(${detailData.source.assetRequest.startTime} - ${
                          detailData.source.assetRequest.returnTime ?? ""
                        })`
                      : ""}
                  </Text>
                </View>

                {detailData.source.assetRequest.startLocation ||
                detailData.source.assetRequest.endLocation ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Route</Text>
                    <Text style={styles.kvValue}>
                      {detailData.source.assetRequest.startLocation || "-"} →{" "}
                      {detailData.source.assetRequest.endLocation || "-"}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Purpose</Text>
                  <Text style={styles.kvValue}>
                    {detailData.source.assetRequest.purpose}
                  </Text>
                </View>

                {detailData.source.assetRequest.assignedAsset ? (
                  <View style={styles.assignedVehicleBox}>
                    <View style={styles.sourceTitleWrap}>
                      <ShieldCheck size={16} color={colors.success} />
                      <Text
                        style={[
                          styles.sourceCardTitle,
                          { color: colors.success },
                        ]}
                      >
                        Assigned Vehicle / Asset
                      </Text>
                    </View>
                    <Text style={styles.assignedVehicleText}>
                      {detailData.source.assetRequest.assignedAsset.name} (
                      {detailData.source.assetRequest.assignedAsset.assetTag})
                    </Text>
                    {detailData.source.assetRequest.assignedAsset.serialNo ? (
                      <Text style={styles.assignedVehicleSub}>
                        Plate / Serial:{" "}
                        {detailData.source.assetRequest.assignedAsset.serialNo}
                      </Text>
                    ) : null}
                    {detailData.source.assetRequest.driver ? (
                      <Text style={styles.assignedVehicleSub}>
                        Driver: {detailData.source.assetRequest.driver.name} (
                        {detailData.source.assetRequest.driver.phone})
                      </Text>
                    ) : null}
                  </View>
                ) : null}

                {detailData.source.assetRequest.reviewedBy ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Reviewed By</Text>
                    <Text style={styles.kvValue}>
                      {detailData.source.assetRequest.reviewedBy.name} (
                      {formatDateTimeDisplay(detailData.source.assetRequest.reviewedAt)})
                    </Text>
                  </View>
                ) : null}

                {detailData.source.assetRequest.reviewNote ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Admin Note</Text>
                    <Text style={styles.kvValue}>
                      {detailData.source.assetRequest.reviewNote}
                    </Text>
                  </View>
                ) : null}

                <PrimaryButton
                  title="Open Asset Requests"
                  onPress={() => {
                    setDetailModalVisible(false);
                    router.push("/(tabs)/assets");
                  }}
                  icon={<ExternalLink size={16} color={colors.textOnPrimary} />}
                  style={styles.jumpBtn}
                />
              </View>
            ) : null}

            {/* Resolved Source Entity: Leave Request */}
            {detailData.source.leaveRequest ? (
              <View style={styles.sourceDetailCard}>
                <View style={styles.sourceCardHeader}>
                  <View style={styles.sourceTitleWrap}>
                    <Calendar size={18} color={colors.primary} />
                    <Text style={styles.sourceCardTitle}>Leave Request</Text>
                  </View>
                  <StatusChip status={detailData.source.leaveRequest.status} compact />
                </View>

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Leave Type</Text>
                  <Text style={styles.kvValue}>
                    {bi(
                      detailData.source.leaveRequest.leaveType.name,
                      detailData.source.leaveRequest.leaveType.nameMy
                    )}{" "}
                    ({detailData.source.leaveRequest.days}d)
                  </Text>
                </View>

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Dates</Text>
                  <Text style={styles.kvValue}>
                    {formatDateDisplay(detailData.source.leaveRequest.startDate)} →{" "}
                    {formatDateDisplay(detailData.source.leaveRequest.endDate)}
                  </Text>
                </View>

                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Reason</Text>
                  <Text style={styles.kvValue}>
                    {detailData.source.leaveRequest.reason}
                  </Text>
                </View>

                {detailData.source.leaveRequest.reviewedBy ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Reviewed By</Text>
                    <Text style={styles.kvValue}>
                      {detailData.source.leaveRequest.reviewedBy.name}
                    </Text>
                  </View>
                ) : null}

                {detailData.source.leaveRequest.reviewNote ? (
                  <View style={styles.kvRow}>
                    <Text style={styles.kvLabel}>Review Note</Text>
                    <Text style={styles.kvValue}>
                      {detailData.source.leaveRequest.reviewNote}
                    </Text>
                  </View>
                ) : null}

                <PrimaryButton
                  title="Open Attendance"
                  onPress={() => {
                    setDetailModalVisible(false);
                    router.push("/(tabs)/attendance");
                  }}
                  icon={<ExternalLink size={16} color={colors.textOnPrimary} />}
                  style={styles.jumpBtn}
                />
              </View>
            ) : null}

            <PrimaryButton
              title={t("common.close")}
              variant="secondary"
              onPress={() => setDetailModalVisible(false)}
            />
          </View>
        )}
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
  markAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.pill,
  },
  markAllText: {
    color: colors.textOnPrimary,
    fontSize: 12,
    fontFamily: fontFamily.bold,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  liveBadge: {
    marginLeft: "auto",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.successBg,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  liveText: {
    fontSize: 11.5,
    fontFamily: fontFamily.bold,
    color: colors.success,
  },
  filterPill: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  filterPillActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterPillText: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  filterPillTextActive: {
    color: colors.textOnPrimary,
  },
  sectionGroup: {
    marginTop: spacing.lg,
  },
  listGap: {
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  emptyWrap: {
    marginTop: spacing.lg,
  },
  notifCard: {
    padding: spacing.md,
  },
  notifCardUnread: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  notifTopRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  notifMainCol: {
    flex: 1,
  },
  sourceTagRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  sourceRightMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sourcePill: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  sourcePillText: {
    fontSize: 10.5,
    fontFamily: fontFamily.bold,
    color: colors.primary,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primary,
  },
  notifTime: {
    fontSize: 11,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
  },
  notifTitle: {
    fontSize: 14.5,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  notifBody: {
    fontSize: 13,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: 3,
  },
  notifFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  footerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    minHeight: touch.min - 8,
    paddingHorizontal: 4,
  },
  readToggleText: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.primary,
  },
  openSourceText: {
    fontSize: 12.5,
    fontFamily: fontFamily.bold,
    color: colors.link,
  },
  modalLoading: {
    paddingVertical: spacing.md,
  },
  modalContent: {
    gap: spacing.md,
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  modalBody: {
    fontSize: 14,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
  },
  sourceDetailCard: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  sourceCardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  sourceTitleWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  sourceCardTitle: {
    fontSize: 14.5,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
  },
  kvLabel: {
    fontSize: 12,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
  },
  kvValue: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    flex: 1,
    textAlign: "right",
  },
  assignedVehicleBox: {
    backgroundColor: colors.successBg,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.xs,
    gap: 3,
  },
  assignedVehicleText: {
    fontSize: 13.5,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
    marginTop: 2,
  },
  assignedVehicleSub: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  jumpBtn: {
    marginTop: spacing.sm,
  },
});
