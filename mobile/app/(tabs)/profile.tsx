import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Image,
  RefreshControl,
  ActivityIndicator,
  Platform,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  Briefcase,
  Calendar,
  Camera,
  CarFront,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Phone,
  Bell,
  Server,
  FileSpreadsheet,
  Wallet,
  LogOut,
  ShieldAlert,
} from "lucide-react-native";
import {
  BottomSheetModal,
  Card,
  ConfirmDialogModal,
  CurvedHeader,
  FormField,
  PrimaryButton,
  SectionHeader,
  SkeletonCard,
  StatusChip,
  useToast,
} from "@/components/ui";
import { colors, palette } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch, type } from "@/theme/typography";
import { apiFetch, resolveMediaUrl } from "@/lib/api";
import { syncAppSession } from "@/lib/sync";
import { formatDateDisplay, formatMMK, getInitials } from "@/lib/format";
import { useAuthStore } from "@/store/auth-store";
import { useTranslation } from "@/store/settings-store";

type ProfileResponse = {
  user: {
    name: string;
    nameMy: string | null;
    email: string;
    role: string;
    lastLoginAt: string | null;
  };
  employee: {
    employeeNo: string;
    firstName: string;
    lastName: string;
    fullNameMy: string | null;
    email: string;
    phone: string | null;
    address: string | null;
    photoUrl: string | null;
    joinDate: string;
    baseSalary: number;
    status: string;
    employmentType: string;
    emergencyContact: string | null;
    emergencyPhone: string | null;
    department: { name: string; nameMy: string | null } | null;
    position: { title: string; titleMy: string | null } | null;
  } | null;
};

export default function ProfileScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const { t, bi, lang } = useTranslation();
  const authUser = useAuthStore((s) => s.user);
  const unreadCount = useAuthStore((s) => s.unreadCount);
  const logout = useAuthStore((s) => s.logout);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);

  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Editable contact fields
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Feedback banner
  const [banner, setBanner] = useState<{ type: "ok" | "err"; message: string } | null>(null);

  // Change password modal
  const [pwdModalVisible, setPwdModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: "ok" | "err"; message: string } | null>(
    null
  );

  const loadProfile = useCallback(async () => {
    try {
      const res = await apiFetch<ProfileResponse>("/api/profile");
      setData(res);
      if (res.employee) {
        setPhone(res.employee.phone ?? "");
        setAddress(res.employee.address ?? "");
        setEmergencyContact(res.employee.emergencyContact ?? "");
        setEmergencyPhone(res.employee.emergencyPhone ?? "");
      }
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to load profile",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setBanner(null);
    await Promise.all([loadProfile(), syncAppSession()]);
  };

  const handlePickAvatar = async () => {
    if (!data?.employee) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setBanner({
          type: "err",
          message: "Photo library permission is required to upload an avatar.",
        });
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];

      setUploadingPhoto(true);
      setBanner(null);

      const formData = new FormData();
      const filename = asset.fileName || `avatar-${Date.now()}.jpg`;
      const mimeType = asset.mimeType || "image/jpeg";

      if (Platform.OS === "web") {
        const blobRes = await fetch(asset.uri);
        const blob = await blobRes.blob();
        formData.append("file", blob, filename);
      } else {
        formData.append("file", {
          uri: asset.uri,
          name: filename,
          type: mimeType,
        } as unknown as Blob);
      }

      const uploadRes = await apiFetch<{ url: string }>("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!uploadRes?.url) {
        throw new Error("Upload did not return a valid image URL.");
      }

      await apiFetch("/api/profile", {
        method: "PATCH",
        body: { photoUrl: uploadRes.url },
      });

      await loadProfile();
      setBanner({ type: "ok", message: "Profile photo updated!" });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Photo upload failed",
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveContact = async () => {
    if (!data?.employee) return;
    setSavingContact(true);
    setBanner(null);
    try {
      await apiFetch("/api/profile", {
        method: "PATCH",
        body: {
          phone: phone.trim(),
          address: address.trim(),
          emergencyContact: emergencyContact.trim(),
          emergencyPhone: emergencyPhone.trim(),
        },
      });
      await loadProfile();
      setBanner({ type: "ok", message: "Contact & emergency details saved!" });
    } catch (err) {
      setBanner({
        type: "err",
        message: err instanceof Error ? err.message : "Failed to update contact info",
      });
    } finally {
      setSavingContact(false);
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwdFeedback({ type: "err", message: "All password fields are required." });
      return;
    }
    if (newPassword.length < 8) {
      setPwdFeedback({ type: "err", message: "New password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: "err", message: "New password and confirmation do not match." });
      return;
    }

    setSavingPwd(true);
    setPwdFeedback(null);
    try {
      await apiFetch("/api/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwdFeedback({ type: "ok", message: "Password changed successfully!" });
      setTimeout(() => {
        setPwdModalVisible(false);
        setPwdFeedback(null);
      }, 1200);
    } catch (err) {
      setPwdFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Password change failed",
      });
    } finally {
      setSavingPwd(false);
    }
  };

  const handleLogout = async () => {
    setLogoutModalVisible(false);
    await logout();
    showToast({ title: "Signed out", message: "Your session has been cleared.", variant: "info" });
    router.replace("/login");
  };

  const user = data?.user ?? authUser;
  const employee = data?.employee ?? null;
  const fullName = employee
    ? bi(`${employee.firstName} ${employee.lastName}`.trim(), employee.fullNameMy)
    : bi(user?.name, user?.nameMy) || "Staff Member";
  const jobTitle = employee?.position
    ? bi(employee.position.title, employee.position.titleMy)
    : user?.role ?? "EMPLOYEE";
  const deptName = employee?.department
    ? bi(employee.department.name, employee.department.nameMy)
    : "Organization";
  const photoUri = resolveMediaUrl(employee?.photoUrl);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        alwaysBounceVertical
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary, colors.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader title={t("profile.title")} showSettingsShortcut bottomSpacing={44} />

        <View style={styles.pageBody}>
          {/* Hero Profile Card */}
          <Card style={styles.heroCard}>
            <Pressable
              style={({ pressed }) => [styles.avatarButton, pressed && styles.pressed]}
              onPress={handlePickAvatar}
              disabled={!employee || uploadingPhoto}
              accessibilityRole="button"
              accessibilityLabel="Change profile photo"
            >
              {photoUri ? (
                <Image source={{ uri: photoUri }} style={styles.avatarImage} />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarInitials}>{getInitials(fullName)}</Text>
                </View>
              )}
              <View style={styles.onlineDot} />
              {employee ? (
                <View style={styles.cameraPill}>
                  {uploadingPhoto ? (
                    <ActivityIndicator size="small" color={colors.textOnPrimary} />
                  ) : (
                    <Camera size={13} color={colors.textOnPrimary} />
                  )}
                </View>
              ) : null}
            </Pressable>

            <Text style={[styles.greetingName, { lineHeight: lineHeightFor(lang, 20) }]}>
              {fullName}
            </Text>
            <Text style={[styles.jobTitleText, { lineHeight: lineHeightFor(lang, 14) }]}>
              {jobTitle} · {deptName}
            </Text>

            <View style={styles.badgeRow}>
              <View style={styles.idPill}>
                <Text style={styles.idPillText}>
                  {employee?.employeeNo ?? user?.role ?? "EMPLOYEE"}
                </Text>
              </View>
              {employee?.status ? (
                <StatusChip status={employee.status === "ACTIVE" ? "APPROVED" : employee.status} label={employee.status} compact />
              ) : null}
            </View>
          </Card>

          {/* Inline Feedback Banner */}
          {banner ? (
            <View
              style={[
                styles.bannerBox,
                banner.type === "ok" ? styles.bannerOk : styles.bannerErr,
              ]}
              accessibilityRole="alert"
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
                    lineHeight: lineHeightFor(lang, 13.5),
                  },
                ]}
              >
                {banner.message}
              </Text>
            </View>
          ) : null}

          {/* Quick Navigation Grid (2 columns x 3 rows for clean bilingual legibility) */}
          <View style={styles.sectionBlock}>
            <View style={styles.gridRow}>
              <Card
                style={styles.gridTile}
                onPress={() => router.push("/(tabs)/attendance")}
                accessibilityLabel={t("tabs.attendance")}
              >
                <View style={[styles.gridIconBox, { backgroundColor: colors.accentSoft }]}>
                  <Calendar size={20} color={colors.accent} />
                </View>
                <Text
                  style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 14) }]}
                  numberOfLines={1}
                >
                  {t("tabs.attendance")}
                </Text>
              </Card>

              <Card
                style={styles.gridTile}
                onPress={() => router.push("/(tabs)/attendance")}
                accessibilityLabel={t("attendance.myLeaveRequests")}
              >
                <View style={[styles.gridIconBox, { backgroundColor: colors.successBg }]}>
                  <FileSpreadsheet size={20} color={colors.success} />
                </View>
                <Text
                  style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 14) }]}
                  numberOfLines={1}
                >
                  {t("attendance.onLeave")}
                </Text>
              </Card>
            </View>

            <View style={styles.gridRow}>
              <Card
                style={styles.gridTile}
                onPress={() => router.push("/(tabs)/assets")}
                accessibilityLabel={t("tabs.assets")}
              >
                <View style={[styles.gridIconBox, { backgroundColor: colors.primarySoft }]}>
                  <CarFront size={20} color={colors.primary} />
                </View>
                <Text
                  style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 14) }]}
                  numberOfLines={1}
                >
                  {t("tabs.assets")}
                </Text>
              </Card>

              <Card style={styles.gridTile}>
                <View style={[styles.gridIconBox, { backgroundColor: colors.warningBg }]}>
                  <Wallet size={20} color={colors.warning} />
                </View>
                <Text
                  style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 13) }]}
                  numberOfLines={1}
                >
                  {t("profile.baseSalary")}
                </Text>
                <Text style={styles.gridTileHighlight} numberOfLines={1}>
                  {employee ? formatMMK(employee.baseSalary) : "-"}
                </Text>
              </Card>
            </View>

            <View style={styles.gridRow}>
              <Card
                style={styles.gridTile}
                onPress={() => router.push("/(tabs)/notifications")}
                accessibilityLabel={t("tabs.notifications")}
              >
                <View style={[styles.gridIconBox, { backgroundColor: colors.accentSoft }]}>
                  <Bell size={20} color={colors.link} />
                </View>
                <View style={styles.tileTextCol}>
                  <Text
                    style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 14) }]}
                    numberOfLines={1}
                  >
                    {t("tabs.notifications")}
                  </Text>
                  <Text style={styles.gridTileHighlight} numberOfLines={1}>
                    {unreadCount}
                  </Text>
                </View>
              </Card>

              <Card
                style={styles.gridTile}
                onPress={() => router.push("/(tabs)/settings")}
                accessibilityLabel={t("tabs.settings")}
              >
                <View style={[styles.gridIconBox, { backgroundColor: colors.surfaceAlt }]}>
                  <Server size={20} color={colors.primary} />
                </View>
                <Text
                  style={[styles.gridTileTitle, { lineHeight: lineHeightFor(lang, 14) }]}
                  numberOfLines={1}
                >
                  {t("tabs.settings")}
                </Text>
              </Card>
            </View>
          </View>

          {loading ? (
            <>
              <SkeletonCard rows={4} />
              <SkeletonCard rows={3} />
            </>
          ) : (
            <>
              {/* Employment Information Card */}
              <Card style={styles.sectionCard}>
                <SectionHeader
                  title={t("profile.employmentInfo")}
                  icon={<Briefcase size={16} color={colors.primary} />}
                />
                {employee ? (
                  <View style={styles.infoList}>
                    {[
                      { label: t("profile.employeeNo"), value: employee.employeeNo },
                      { label: t("profile.department"), value: deptName },
                      { label: t("profile.position"), value: jobTitle },
                      { label: t("profile.joinDate"), value: formatDateDisplay(employee.joinDate) },
                      { label: t("profile.baseSalary"), value: formatMMK(employee.baseSalary) },
                      { label: t("profile.employmentType"), value: employee.employmentType },
                    ].map((row, idx, arr) => (
                      <View
                        key={row.label}
                        style={[styles.infoRow, idx === arr.length - 1 && styles.infoRowLast]}
                      >
                        <Text
                          style={[styles.infoLabel, { lineHeight: lineHeightFor(lang, 12.5) }]}
                        >
                          {row.label}
                        </Text>
                        <Text
                          style={[styles.infoValue, { lineHeight: lineHeightFor(lang, 15) }]}
                        >
                          {row.value}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : (
                  <Text style={[styles.unlinkedNote, { lineHeight: lineHeightFor(lang, 14) }]}>
                    No employee record linked.
                  </Text>
                )}
              </Card>

              {/* Editable Contact Card */}
              {employee ? (
                <Card style={styles.sectionCard}>
                  <SectionHeader
                    title={t("profile.contactInfo")}
                    icon={<Phone size={16} color={colors.accent} />}
                  />

                  <FormField
                    label={t("profile.phone")}
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="+95 9..."
                    keyboardType="phone-pad"
                  />

                  <FormField
                    label={t("profile.address")}
                    value={address}
                    onChangeText={setAddress}
                    placeholder="Street, Township, City"
                    multiline
                  />

                  <SectionHeader
                    title={t("profile.emergencyContact")}
                    icon={<ShieldAlert size={16} color={colors.warning} />}
                    style={styles.subSectionHeader}
                  />

                  <FormField
                    label={t("profile.emergencyContact")}
                    value={emergencyContact}
                    onChangeText={setEmergencyContact}
                    placeholder="Contact Person Name"
                  />

                  <FormField
                    label={t("profile.emergencyPhone")}
                    value={emergencyPhone}
                    onChangeText={setEmergencyPhone}
                    placeholder="+95 9..."
                    keyboardType="phone-pad"
                  />

                  <PrimaryButton
                    title={t("common.save")}
                    onPress={handleSaveContact}
                    loading={savingContact}
                    variant="primary"
                  />
                </Card>
              ) : null}

              {/* Security & Sign Out */}
              <View style={styles.footerActions}>
                <PrimaryButton
                  title={t("profile.changePassword")}
                  onPress={() => {
                    setPwdFeedback(null);
                    setPwdModalVisible(true);
                  }}
                  variant="secondary"
                  icon={<KeyRound size={17} color={colors.primary} />}
                />

                <PrimaryButton
                  title={t("settings.logout")}
                  onPress={() => setLogoutModalVisible(true)}
                  variant="danger"
                  icon={<LogOut size={17} color={colors.danger} />}
                />
              </View>
            </>
          )}
        </View>
      </ScrollView>

      {/* Change Password Bottom Sheet */}
      <BottomSheetModal
        visible={pwdModalVisible}
        onClose={() => setPwdModalVisible(false)}
        title={t("profile.changePassword")}
      >
        {pwdFeedback ? (
          <View
            style={[
              styles.bannerBox,
              { marginTop: 0, marginBottom: spacing.md },
              pwdFeedback.type === "ok" ? styles.bannerOk : styles.bannerErr,
            ]}
          >
            <Text
              style={[
                styles.bannerText,
                {
                  color: pwdFeedback.type === "ok" ? colors.success : colors.danger,
                  lineHeight: lineHeightFor(lang, 13.5),
                },
              ]}
            >
              {pwdFeedback.message}
            </Text>
          </View>
        ) : null}

        <FormField
          label={t("profile.currentPassword")}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          secureTextEntry
          placeholder="••••••••"
        />

        <FormField
          label={t("profile.newPassword")}
          value={newPassword}
          onChangeText={setNewPassword}
          secureTextEntry
          placeholder="••••••••"
        />

        <FormField
          label={t("profile.confirmPassword")}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          secureTextEntry
          placeholder="••••••••"
        />

        <PrimaryButton
          title={t("common.save")}
          onPress={handleChangePassword}
          loading={savingPwd}
          variant="primary"
          style={{ marginTop: spacing.xs }}
        />
      </BottomSheetModal>

      <ConfirmDialogModal
        visible={logoutModalVisible}
        title={t("settings.logout")}
        message="Sign out of your HRMS account on this device? Works immediately even when offline."
        confirmLabel={t("settings.logout")}
        cancelLabel={t("common.cancel") || "Cancel"}
        variant="danger"
        onConfirm={handleLogout}
        onCancel={() => setLogoutModalVisible(false)}
      />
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
  heroCard: {
    marginTop: -28,
    alignItems: "center",
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
  avatarButton: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.accentSoft,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
    position: "relative",
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: radius.pill,
  },
  avatarFallback: {
    width: 80,
    height: 80,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    color: colors.textOnPrimary,
    fontSize: 26,
    fontFamily: fontFamily.bold,
  },
  onlineDot: {
    position: "absolute",
    top: 2,
    right: 2,
    width: 15,
    height: 15,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    borderWidth: 2.5,
    borderColor: colors.surface,
  },
  cameraPill: {
    position: "absolute",
    bottom: -2,
    right: -2,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },
  greetingName: {
    ...type.title,
    color: colors.textPrimary,
    textAlign: "center",
  },
  jobTitleText: {
    fontSize: 14,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    textAlign: "center",
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  idPill: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  idPillText: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.primary,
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
    fontSize: 13.5,
    fontFamily: fontFamily.semibold,
  },
  sectionBlock: {
    marginTop: spacing.lg,
    gap: spacing.md,
  },
  gridRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  gridTile: {
    flex: 1,
    minHeight: 88,
    padding: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  gridIconBox: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  tileTextCol: {
    alignItems: "center",
  },
  gridTileTitle: {
    fontSize: 13.5,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    textAlign: "center",
  },
  gridTileHighlight: {
    fontSize: 12,
    fontFamily: fontFamily.bold,
    color: colors.link,
    marginTop: 2,
    textAlign: "center",
  },
  sectionCard: {
    marginTop: spacing.lg,
  },
  infoList: {
    gap: spacing.sm,
  },
  infoRow: {
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  infoRowLast: {
    paddingBottom: 0,
    borderBottomWidth: 0,
  },
  infoLabel: {
    fontSize: 12.5,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
  },
  infoValue: {
    fontSize: 15,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
    marginTop: 2,
  },
  unlinkedNote: {
    fontSize: 14,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
  },
  subSectionHeader: {
    marginTop: spacing.sm,
  },
  footerActions: {
    marginTop: spacing.xl,
    gap: spacing.md,
  },
  pressed: {
    opacity: 0.85,
  },
});
