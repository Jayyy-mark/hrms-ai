import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  RefreshControl,
  Switch,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import {
  CarFront,
  Bike,
  Laptop,
  MapPin,
  Clock,
  Users,
  Plus,
  CheckCircle2,
  AlertCircle,
  XCircle,
  RotateCcw,
  ShieldCheck,
} from "lucide-react-native";
import {
  CurvedHeader,
  Card,
  StatusChip,
  PrimaryButton,
  StatTile,
  EmptyState,
  SkeletonCard,
  FormField,
  BottomSheetModal,
} from "@/components/ui";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import { apiFetch } from "@/lib/api";
import { syncAppSession } from "@/lib/sync";
import { useMobileRealtime } from "@/lib/realtime";
import { formatDateDisplay, toYangonDateKey } from "@/lib/format";
import { useTranslation } from "@/store/settings-store";

type AvailabilityData = {
  cars: { total: number; available: number; assigned: number; maintenance: number };
  motorcycles: { total: number; available: number; assigned: number; maintenance: number };
  availableAssets: Array<{
    id: string;
    assetTag: string;
    name: string;
    category: string;
    subCategory: string | null;
    capacity: number | null;
    serialNo: string | null;
    status: string;
    condition: string;
  }>;
};

type AssetRequestItem = {
  id: string;
  requestNo: string;
  category: string; // VEHICLE | ELECTRONICS | FURNITURE | OTHER
  vehicleType: string | null; // CAR | MOTORCYCLE
  requestDate: string;
  startTime: string | null;
  returnTime: string | null;
  startLocation: string | null;
  endLocation: string | null;
  passengers: number | null;
  waitingTime: boolean;
  purpose: string;
  status: string; // PENDING | APPROVED | REJECTED | CANCELLED | RETURNED
  assignedAsset: {
    id: string;
    assetTag: string;
    name: string;
    category: string;
    subCategory: string | null;
    serialNo: string | null;
    status: string;
  } | null;
  driver?: {
    id: string;
    name: string;
    nameMy: string | null;
    phone: string;
    licenseNo: string | null;
  } | null;
  reviewedBy: { id: string; name: string } | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  returnedAt: string | null;
  createdAt: string;
};

const FILTER_TABS = ["ALL", "PENDING", "APPROVED", "RETURNED", "REJECTED"] as const;

export default function AssetsRequestScreen() {
  const { t, lang } = useTranslation();
  const todayKey = useMemo(() => toYangonDateKey(new Date()), []);

  const [requests, setRequests] = useState<AssetRequestItem[]>([]);
  const [availability, setAvailability] = useState<AvailabilityData | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [banner, setBanner] = useState<{ type: "ok" | "err"; message: string } | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);

  // New Asset/Vehicle Request Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [category, setCategory] = useState<"VEHICLE" | "ELECTRONICS" | "FURNITURE" | "OTHER">(
    "VEHICLE"
  );
  const [vehicleType, setVehicleType] = useState<"CAR" | "MOTORCYCLE">("CAR");
  const [requestDate, setRequestDate] = useState<string>(todayKey);
  const [startTime, setStartTime] = useState<string>("09:00");
  const [returnTime, setReturnTime] = useState<string>("17:00");
  const [startLocation, setStartLocation] = useState<string>("Head Office");
  const [endLocation, setEndLocation] = useState<string>("");
  const [passengers, setPassengers] = useState<string>("1");
  const [waitingTime, setWaitingTime] = useState<boolean>(true);
  const [purpose, setPurpose] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await apiFetch<{
        requests: AssetRequestItem[];
        availability: AvailabilityData;
      }>("/api/asset-requests?mine=1&pageSize=50");
      setRequests(res?.requests ?? []);
      setAvailability(res?.availability ?? null);
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to load asset requests",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  useMobileRealtime("asset_request", loadData);

  const filteredRequests = useMemo(() => {
    if (statusFilter === "ALL") return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const handleSubmitRequest = async () => {
    if (!purpose.trim() || purpose.trim().length < 2) {
      setBanner({ type: "err", message: "Please enter the purpose of your request." });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(requestDate.trim())) {
      setBanner({ type: "err", message: "Request date must be in YYYY-MM-DD format." });
      return;
    }

    setSubmitting(true);
    setBanner(null);
    try {
      const pax = Math.max(1, Math.min(50, Number.parseInt(passengers, 10) || 1));
      const res = await apiFetch<{ request: AssetRequestItem }>("/api/asset-requests", {
        method: "POST",
        body: {
          category,
          vehicleType: category === "VEHICLE" ? vehicleType : null,
          requestDate: requestDate.trim(),
          startTime: startTime.trim() || null,
          returnTime: returnTime.trim() || null,
          startLocation: startLocation.trim() || null,
          endLocation: endLocation.trim() || null,
          passengers: category === "VEHICLE" ? pax : null,
          waitingTime: category === "VEHICLE" ? waitingTime : false,
          purpose: purpose.trim(),
        },
      });

      setModalVisible(false);
      setPurpose("");
      setEndLocation("");
      await loadData();
      setBanner({
        type: "ok",
        message: `Submitted ${res?.request?.requestNo ?? "request"}! You will receive a notification once approved by Admin.`,
      });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Could not submit request",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestAction = async (id: string, action: "CANCEL" | "RETURN") => {
    setActionId(id);
    setBanner(null);
    try {
      await apiFetch(`/api/asset-requests/${id}`, {
        method: "PUT",
        body: { action },
      });
      await loadData();
      setBanner({
        type: "ok",
        message:
          action === "RETURN"
            ? "Vehicle / asset marked as returned!"
            : "Pending request cancelled.",
      });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Action failed",
      });
    } finally {
      setActionId(null);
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
              setBanner(null);
              await Promise.all([loadData(), syncAppSession()]);
            }}
            tintColor={colors.primary}
            colors={[colors.primary, colors.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader
          title={t("assets.title")}
          bottomSpacing={18}
          rightSlot={
            <Pressable
              style={({ pressed }) => [
                styles.headerNewBtn,
                pressed && { opacity: 0.85 },
              ]}
              onPress={() => setModalVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t("assets.newRequest")}
              hitSlop={4}
            >
              <Plus size={16} color={colors.textOnPrimary} />
              <Text
                style={[
                  styles.headerNewBtnText,
                  { lineHeight: lineHeightFor(lang, 12) },
                ]}
              >
                {t("assets.newRequest")}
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

          {/* Live Vehicle Availability Summary Cards */}
          <View style={styles.availabilityRow}>
            <StatTile
              style={styles.flex}
              icon={<CarFront size={20} color={colors.primary} />}
              iconBg={colors.primarySoft}
              value={
                availability
                  ? `${availability.cars.available} / ${availability.cars.total}`
                  : "-"
              }
              valueColor={colors.primary}
              label={t("assets.carsAvailable")}
              onPress={() => {
                setCategory("VEHICLE");
                setVehicleType("CAR");
                setModalVisible(true);
              }}
            />

            <StatTile
              style={styles.flex}
              icon={<Bike size={20} color={colors.accent} />}
              iconBg={colors.accentSoft}
              value={
                availability
                  ? `${availability.motorcycles.available} / ${availability.motorcycles.total}`
                  : "-"
              }
              valueColor={colors.accent}
              label={t("assets.motosAvailable")}
              onPress={() => {
                setCategory("VEHICLE");
                setVehicleType("MOTORCYCLE");
                setModalVisible(true);
              }}
            />
          </View>

          {/* Status Filter Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.filterScrollWrap}
            contentContainerStyle={styles.filterScroll}
          >
            {FILTER_TABS.map((tab) => {
              const active = statusFilter === tab;
              return (
                <Pressable
                  key={tab}
                  style={({ pressed }) => [
                    styles.filterChip,
                    active && styles.filterChipActive,
                    pressed && { opacity: 0.8 },
                  ]}
                  onPress={() => setStatusFilter(tab)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {tab}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Requests Feed */}
          {loading ? (
            <View style={styles.feedList}>
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </View>
          ) : filteredRequests.length === 0 ? (
            <EmptyState
              style={styles.emptyCard}
              icon={<CarFront size={32} color={colors.textMuted} />}
              title="No Requests"
              actionLabel={t("assets.newRequest")}
              onActionPress={() => setModalVisible(true)}
            />
          ) : (
            <View style={styles.feedList}>
              {filteredRequests.map((item) => {
                const isCar = item.category === "VEHICLE" && item.vehicleType === "CAR";
                const isMoto = item.category === "VEHICLE" && item.vehicleType === "MOTORCYCLE";

                return (
                  <Card key={item.id} style={styles.reqCard}>
                    <View style={styles.reqHeader}>
                      <View style={styles.reqTitleRow}>
                        <View
                          style={[
                            styles.reqTypeIcon,
                            {
                              backgroundColor: isMoto
                                ? colors.accentSoft
                                : colors.primarySoft,
                            },
                          ]}
                        >
                          {isMoto ? (
                            <Bike size={20} color={colors.accent} />
                          ) : isCar ? (
                            <CarFront size={20} color={colors.primary} />
                          ) : (
                            <Laptop size={20} color={colors.primary} />
                          )}
                        </View>
                        <View style={styles.flex}>
                          <Text
                            style={[
                              styles.reqNoText,
                              { lineHeight: lineHeightFor(lang, 15) },
                            ]}
                            numberOfLines={1}
                          >
                            {item.category === "VEHICLE"
                              ? item.vehicleType === "MOTORCYCLE"
                                ? "Motorcycle"
                                : "Company Car"
                              : item.category}
                          </Text>
                          <Text style={styles.reqDateText}>
                            {item.requestNo} · {formatDateDisplay(item.requestDate)}
                          </Text>
                        </View>
                      </View>

                      <StatusChip status={item.status} compact />
                    </View>

                    <Text
                      style={[
                        styles.purposeText,
                        { lineHeight: lineHeightFor(lang, 14) },
                      ]}
                    >
                      {item.purpose}
                    </Text>

                    {/* Trip Route & Schedule Metadata */}
                    {item.category === "VEHICLE" ? (
                      <View style={styles.metaBox}>
                        {item.startLocation || item.endLocation ? (
                          <View style={styles.metaRow}>
                            <MapPin size={14} color={colors.primary} />
                            <Text
                              style={[
                                styles.metaText,
                                { lineHeight: lineHeightFor(lang, 13) },
                              ]}
                            >
                              {item.startLocation && item.endLocation
                                ? `${item.startLocation} → ${item.endLocation}`
                                : item.endLocation || item.startLocation}
                            </Text>
                          </View>
                        ) : null}

                        <View style={styles.metaRow}>
                          <Clock size={14} color={colors.accent} />
                          <Text style={styles.metaText}>
                            {item.startTime || "--:--"} – {item.returnTime || "--:--"}
                            {item.waitingTime ? " · Waiting" : ""}
                          </Text>
                        </View>

                        <View style={styles.metaRow}>
                          <Users size={14} color={colors.textSecondary} />
                          <Text style={styles.metaText}>{item.passengers ?? 1} pax</Text>
                        </View>
                      </View>
                    ) : null}

                    {/* Assigned Vehicle / Driver / Approval Info */}
                    {item.assignedAsset ? (
                      <View style={styles.assignedBanner}>
                        <View style={styles.assignedTopRow}>
                          <ShieldCheck size={16} color={colors.success} />
                          <Text
                            style={[
                              styles.assignedTitle,
                              { lineHeight: lineHeightFor(lang, 13.5) },
                            ]}
                          >
                            {item.assignedAsset.name} ({item.assignedAsset.assetTag})
                          </Text>
                        </View>
                        {item.assignedAsset.serialNo ? (
                          <Text style={styles.assignedSub}>
                            Plate: {item.assignedAsset.serialNo}
                          </Text>
                        ) : null}
                        {item.driver ? (
                          <Text style={styles.assignedSub}>
                            Driver: {item.driver.name} ({item.driver.phone})
                          </Text>
                        ) : null}
                        {item.reviewNote ? (
                          <Text
                            style={[
                              styles.assignedNote,
                              { lineHeight: lineHeightFor(lang, 12.5) },
                            ]}
                          >
                            {item.reviewNote}
                          </Text>
                        ) : null}
                      </View>
                    ) : item.reviewNote ? (
                      <View style={styles.rejectedNoteBox}>
                        <Text
                          style={[
                            styles.rejectedNoteText,
                            { lineHeight: lineHeightFor(lang, 12.5) },
                          ]}
                        >
                          {item.reviewNote}
                        </Text>
                      </View>
                    ) : null}

                    {/* Lifecycle Actions: Cancel (PENDING) or Mark Returned (APPROVED) */}
                    {item.status === "PENDING" ? (
                      <View style={styles.actionRow}>
                        <PrimaryButton
                          title={t("assets.cancelRequest")}
                          variant="danger"
                          loading={actionId === item.id}
                          onPress={() => handleRequestAction(item.id, "CANCEL")}
                          icon={<XCircle size={15} color={colors.danger} />}
                          style={styles.compactActionBtn}
                        />
                      </View>
                    ) : item.status === "APPROVED" ? (
                      <View style={styles.actionRow}>
                        <PrimaryButton
                          title={t("assets.markReturned")}
                          variant="primary"
                          loading={actionId === item.id}
                          onPress={() => handleRequestAction(item.id, "RETURN")}
                          icon={<RotateCcw size={15} color={colors.textOnPrimary} />}
                          style={styles.compactActionBtn}
                        />
                      </View>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      {/* New Vehicle / Asset Request Bottom Sheet */}
      <BottomSheetModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        title={t("assets.newRequest")}
      >
        {/* Category Tabs */}
        <Text style={styles.fieldLabel}>Category</Text>
        <View style={styles.catRow}>
          {(["VEHICLE", "ELECTRONICS", "FURNITURE", "OTHER"] as const).map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                style={({ pressed }) => [
                  styles.catChip,
                  active && styles.catChipActive,
                  pressed && { opacity: 0.85 },
                ]}
                onPress={() => setCategory(cat)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.catChipText,
                    active && styles.catChipTextActive,
                  ]}
                >
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Vehicle Type Selector (CAR vs MOTORCYCLE) */}
        {category === "VEHICLE" ? (
          <>
            <Text style={styles.fieldLabel}>Vehicle</Text>
            <View style={styles.vehicleTypeRow}>
              <Pressable
                style={({ pressed }) => [
                  styles.vehicleTypeCard,
                  vehicleType === "CAR" && styles.vehicleTypeCardActive,
                  pressed && { opacity: 0.88 },
                ]}
                onPress={() => setVehicleType("CAR")}
                accessibilityRole="button"
                accessibilityState={{ selected: vehicleType === "CAR" }}
              >
                <CarFront
                  size={22}
                  color={vehicleType === "CAR" ? colors.textOnPrimary : colors.primary}
                />
                <Text
                  style={[
                    styles.vehicleTypeTitle,
                    vehicleType === "CAR" && styles.vehicleTypeTitleActive,
                    { lineHeight: lineHeightFor(lang, 14) },
                  ]}
                >
                  {t("assets.car")}
                </Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.vehicleTypeCard,
                  vehicleType === "MOTORCYCLE" && styles.vehicleTypeCardActiveAccent,
                  pressed && { opacity: 0.88 },
                ]}
                onPress={() => setVehicleType("MOTORCYCLE")}
                accessibilityRole="button"
                accessibilityState={{ selected: vehicleType === "MOTORCYCLE" }}
              >
                <Bike
                  size={22}
                  color={vehicleType === "MOTORCYCLE" ? colors.textOnPrimary : colors.accent}
                />
                <Text
                  style={[
                    styles.vehicleTypeTitle,
                    vehicleType === "MOTORCYCLE" && styles.vehicleTypeTitleActive,
                    { lineHeight: lineHeightFor(lang, 14) },
                  ]}
                >
                  {t("assets.motorcycle")}
                </Text>
              </Pressable>
            </View>
          </>
        ) : null}

        <FormField
          label="Date"
          value={requestDate}
          onChangeText={setRequestDate}
          placeholder="2026-11-15"
          containerStyle={styles.fieldGap}
        />

        {category === "VEHICLE" ? (
          <>
            <View style={styles.twoColRow}>
              <FormField
                label="Start Time"
                value={startTime}
                onChangeText={setStartTime}
                placeholder="09:00"
                containerStyle={styles.col}
              />
              <FormField
                label="Return Time"
                value={returnTime}
                onChangeText={setReturnTime}
                placeholder="17:00"
                containerStyle={styles.col}
              />
            </View>

            <View style={styles.twoColRow}>
              <FormField
                label="From"
                value={startLocation}
                onChangeText={setStartLocation}
                placeholder="Head Office"
                containerStyle={styles.col}
              />
              <FormField
                label="To"
                value={endLocation}
                onChangeText={setEndLocation}
                placeholder="Destination"
                containerStyle={styles.col}
              />
            </View>

            <View style={styles.twoColRow}>
              <FormField
                label="Passengers"
                value={passengers}
                onChangeText={setPassengers}
                keyboardType="number-pad"
                placeholder="1"
                containerStyle={styles.col}
              />
              <View style={[styles.col, styles.switchCol]}>
                <Text style={styles.fieldLabel}>Waiting Time</Text>
                <View style={styles.switchWrap}>
                  <Switch
                    value={waitingTime}
                    onValueChange={setWaitingTime}
                    trackColor={{ false: colors.border, true: colors.primary }}
                    thumbColor={colors.surface}
                  />
                </View>
              </View>
            </View>
          </>
        ) : null}

        <FormField
          label="Purpose"
          value={purpose}
          onChangeText={setPurpose}
          placeholder="Reason for request..."
          multiline
          numberOfLines={3}
          style={styles.textArea}
          containerStyle={styles.fieldGap}
        />

        <View style={styles.modalActions}>
          <PrimaryButton
            title={t("common.submit")}
            loading={submitting}
            onPress={handleSubmitRequest}
          />
          <PrimaryButton
            title={t("common.cancel")}
            variant="secondary"
            onPress={() => setModalVisible(false)}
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
  headerNewBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: colors.accent,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.pill,
  },
  headerNewBtnText: {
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
  availabilityRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  filterScrollWrap: {
    marginTop: spacing.md,
  },
  filterScroll: {
    gap: spacing.sm,
    paddingVertical: 2,
  },
  filterChip: {
    minHeight: 42,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.textOnPrimary,
  },
  feedList: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  emptyCard: {
    marginTop: spacing.md,
  },
  reqCard: {
    gap: spacing.sm,
  },
  reqHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  reqTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flex: 1,
  },
  reqTypeIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  reqNoText: {
    fontSize: 15,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  reqDateText: {
    fontSize: 12,
    fontFamily: fontFamily.medium,
    color: colors.textMuted,
    marginTop: 2,
  },
  purposeText: {
    fontSize: 14,
    fontFamily: fontFamily.medium,
    color: colors.textPrimary,
  },
  metaBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  metaText: {
    flex: 1,
    fontSize: 13,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
  },
  assignedBanner: {
    backgroundColor: colors.successBg,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 3,
  },
  assignedTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  assignedTitle: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: fontFamily.bold,
    color: colors.success,
  },
  assignedSub: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  assignedNote: {
    fontSize: 12.5,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: 2,
  },
  rejectedNoteBox: {
    backgroundColor: colors.dangerBg,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rejectedNoteText: {
    fontSize: 12.5,
    fontFamily: fontFamily.medium,
    color: colors.danger,
  },
  actionRow: {
    marginTop: spacing.xs,
  },
  compactActionBtn: {
    minHeight: 44,
    paddingVertical: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginBottom: 6,
  },
  fieldGap: {
    marginBottom: spacing.md,
  },
  catRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  catChip: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  catChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  catChipText: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  catChipTextActive: {
    color: colors.textOnPrimary,
  },
  vehicleTypeRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  vehicleTypeCard: {
    flex: 1,
    minHeight: touch.min + 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  vehicleTypeCardActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  vehicleTypeCardActiveAccent: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  vehicleTypeTitle: {
    fontSize: 14,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  vehicleTypeTitleActive: {
    color: colors.textOnPrimary,
  },
  twoColRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  col: {
    flex: 1,
  },
  switchCol: {
    justifyContent: "space-between",
  },
  switchWrap: {
    minHeight: touch.min,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: "top",
    paddingTop: spacing.sm,
  },
  modalActions: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
