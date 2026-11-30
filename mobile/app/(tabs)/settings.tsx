import React, { useEffect, useState } from "react";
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
import { useRouter } from "expo-router";
import {
  Server,
  Globe,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  LogOut,
  RotateCcw,
  Wifi,
  Volume2,
  Check,
} from "lucide-react-native";
import {
  CurvedHeader,
  Card,
  ConfirmDialogModal,
  PrimaryButton,
  SectionHeader,
  FormField,
  useToast,
} from "@/components/ui";
import { colors } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";
import {
  DEFAULT_SERVER_URL,
  useSettingsStore,
  useTranslation,
  type GroupingWindowMs,
} from "@/store/settings-store";
import { useAuthStore } from "@/store/auth-store";
import { apiFetch, testServerConnection } from "@/lib/api";
import { syncAppSession } from "@/lib/sync";
import { previewMobileNotificationSound } from "@/lib/sound-manager";

const URL_PRESETS = __DEV__
  ? ([
      { label: "Default", url: DEFAULT_SERVER_URL },
      { label: "Localhost", url: "http://localhost:3000" },
      { label: "Android Emu", url: "http://10.0.2.2:3000" },
    ] as const)
  : ([{ label: "Default", url: DEFAULT_SERVER_URL }] as const);

export default function SettingsScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const { t, lang, setLang } = useTranslation();

  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const setServerUrl = useSettingsStore((s) => s.setServerUrl);
  const setBranding = useSettingsStore((s) => s.setBranding);
  const notificationPrefs = useSettingsStore((s) => s.notificationPrefs);
  const updateNotificationPrefs = useSettingsStore((s) => s.updateNotificationPrefs);

  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [logoutModalVisible, setLogoutModalVisible] = useState(false);

  const [draftUrl, setDraftUrl] = useState(serverUrl);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    message: string;
  } | null>(null);

  useEffect(() => {
    setDraftUrl(serverUrl);
  }, [serverUrl]);

  const handleTestConnection = async () => {
    setTesting(true);
    setFeedback(null);
    const res = await testServerConnection(draftUrl);
    setDraftUrl(res.normalizedUrl);
    setTesting(false);
    if (res.ok) {
      if (res.companyName) {
        setBranding({
          companyName: res.companyName,
          companyNameMy: res.companyNameMy || res.companyName,
        });
      }
      setFeedback({
        type: "ok",
        message: res.note
          ? `Connected to "${res.companyName ?? "HRMS Server"}" at ${res.normalizedUrl}. ${res.note}`
          : `Connected to "${res.companyName ?? "HRMS Server"}" at ${res.normalizedUrl}`,
      });
    } else {
      setFeedback({
        type: "err",
        message: res.error ?? "Could not reach server",
      });
    }
  };

  const handleSaveServerUrl = async () => {
    setSaving(true);
    setFeedback(null);
    const normalized = await setServerUrl(draftUrl);
    setDraftUrl(normalized);

    const check = await testServerConnection(normalized);
    if (check.ok && check.normalizedUrl !== normalized) {
      await setServerUrl(check.normalizedUrl);
      setDraftUrl(check.normalizedUrl);
    }
    setSaving(false);

    if (check.ok) {
      if (check.companyName) {
        setBranding({
          companyName: check.companyName,
          companyNameMy: check.companyNameMy || check.companyName,
        });
      }
      setFeedback({
        type: "ok",
        message: check.note
          ? `Saved Server URL (${check.normalizedUrl}) and verified connection! ${check.note}`
          : `Saved Server URL (${check.normalizedUrl}) and verified connection!`,
      });
    } else {
      setFeedback({
        type: "ok",
        message: `Saved Server URL (${normalized}). Note: Server did not respond to ping yet.`,
      });
    }
  };

  const handleResetDefault = async () => {
    setDraftUrl(DEFAULT_SERVER_URL);
    await setServerUrl(DEFAULT_SERVER_URL);
    setFeedback({
      type: "ok",
      message: `Reset Server URL to default (${DEFAULT_SERVER_URL}).`,
    });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await syncAppSession();
      const check = await testServerConnection(serverUrl);
      if (check.ok) {
        setFeedback({
          type: "ok",
          message: `Synced with "${check.companyName ?? "HRMS Server"}"`,
        });
      } else {
        setFeedback({
          type: "err",
          message: check.error ?? "Could not reach server",
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    setLogoutModalVisible(false);
    await logout();
    showToast({ title: "Signed out", message: "Logged out cleanly.", variant: "info" });
    router.replace("/login");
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
            onRefresh={handleRefresh}
            tintColor={colors.primary}
            colors={[colors.primary, colors.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <CurvedHeader title={t("settings.title")} bottomSpacing={18} />

        <View style={styles.pageBody}>
          {/* 1. Server URL Configuration */}
          <View style={styles.sectionBlock}>
            <SectionHeader title={t("settings.serverSection")} />
            <Card>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                  <Server size={18} color={colors.primary} />
                </View>
                <Text
                  style={[
                    styles.cardSubtitle,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  API Endpoint
                </Text>
              </View>

              <FormField
                label="Server URL"
                value={draftUrl}
                onChangeText={(v) => {
                  setDraftUrl(v);
                  setFeedback(null);
                }}
                placeholder="http://localhost:3000"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                containerStyle={styles.urlFieldWrap}
              />

              <View style={styles.presetsRow}>
                {URL_PRESETS.map((preset) => {
                  const isCurrent = draftUrl === preset.url;
                  return (
                    <Pressable
                      key={preset.url}
                      style={({ pressed }) => [
                        styles.presetChip,
                        isCurrent && styles.presetChipActive,
                        pressed && { opacity: 0.8 },
                      ]}
                      onPress={() => {
                        setDraftUrl(preset.url);
                        setFeedback(null);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isCurrent }}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          isCurrent && styles.presetChipTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {feedback ? (
                <View
                  style={[
                    styles.feedbackBox,
                    feedback.type === "ok" ? styles.feedbackOk : styles.feedbackErr,
                  ]}
                >
                  {feedback.type === "ok" ? (
                    <CheckCircle2 size={18} color={colors.success} />
                  ) : (
                    <AlertCircle size={18} color={colors.danger} />
                  )}
                  <Text
                    style={[
                      styles.feedbackText,
                      {
                        color: feedback.type === "ok" ? colors.success : colors.danger,
                        lineHeight: lineHeightFor(lang, 12.5),
                      },
                    ]}
                  >
                    {feedback.message}
                  </Text>
                </View>
              ) : null}

              <View style={styles.buttonRow}>
                <PrimaryButton
                  title={t("settings.testConnection")}
                  variant="secondary"
                  loading={testing}
                  onPress={handleTestConnection}
                  icon={<Wifi size={16} color={colors.primary} />}
                  style={styles.flex}
                />
                <PrimaryButton
                  title={t("settings.saveUrl")}
                  variant="primary"
                  loading={saving}
                  onPress={handleSaveServerUrl}
                  style={styles.flex}
                />
              </View>

              <Pressable
                style={({ pressed }) => [
                  styles.resetRow,
                  pressed && { opacity: 0.7 },
                ]}
                onPress={handleResetDefault}
                accessibilityRole="button"
                accessibilityLabel="Reset Default"
              >
                <RotateCcw size={14} color={colors.textSecondary} />
                <Text style={styles.resetText}>Reset Default</Text>
              </Pressable>
            </Card>
          </View>

          {/* 2. Notification Sound & Alert Preferences */}
          <View style={styles.sectionBlock}>
            <SectionHeader title="Notifications" />
            <Card>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.accentSoft }]}>
                  <Volume2 size={18} color={colors.accent} />
                </View>
                <Text
                  style={[
                    styles.cardSubtitle,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  Sound & Alert Controls
                </Text>
              </View>

              <View style={styles.prefRow}>
                <Text
                  style={[styles.prefLabel, { lineHeight: lineHeightFor(lang, 14) }]}
                >
                  Sound Alert
                </Text>
                <Switch
                  value={notificationPrefs.soundEnabled}
                  onValueChange={(v) => void updateNotificationPrefs({ soundEnabled: v })}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.surface}
                />
              </View>

              <View style={styles.prefRow}>
                <Text
                  style={[styles.prefLabel, { lineHeight: lineHeightFor(lang, 14) }]}
                >
                  Vibration
                </Text>
                <Switch
                  value={notificationPrefs.vibrationEnabled}
                  onValueChange={(v) =>
                    void updateNotificationPrefs({ vibrationEnabled: v })
                  }
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.surface}
                />
              </View>

              <View style={[styles.prefRow, styles.prefRowLast]}>
                <Text
                  style={[styles.prefLabel, { lineHeight: lineHeightFor(lang, 14) }]}
                >
                  Live Banners & Alerts
                </Text>
                <Switch
                  value={notificationPrefs.bannerEnabled}
                  onValueChange={(v) => void updateNotificationPrefs({ bannerEnabled: v })}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.surface}
                />
              </View>

              <Text style={styles.fieldLabel}>Grouping Window</Text>
              <View style={styles.segmentedRow}>
                {([1000, 3000, 5000] as GroupingWindowMs[]).map((ms) => {
                  const active = notificationPrefs.groupingWindowMs === ms;
                  return (
                    <Pressable
                      key={ms}
                      style={({ pressed }) => [
                        styles.segmentBtn,
                        active && styles.segmentBtnActive,
                        pressed && { opacity: 0.85 },
                      ]}
                      onPress={() =>
                        void updateNotificationPrefs({ groupingWindowMs: ms })
                      }
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.segmentBtnText,
                          active && styles.segmentBtnTextActive,
                        ]}
                      >
                        {ms / 1000}s{ms === 3000 ? " (Rec)" : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>
                Categories
              </Text>
              <View style={styles.presetsRow}>
                {(
                  [
                    { key: "assetRequests", label: "Assets" },
                    { key: "leaveRequests", label: "Leave" },
                    { key: "system", label: "System" },
                  ] as const
                ).map((cat) => {
                  const active = notificationPrefs.categories[cat.key];
                  return (
                    <Pressable
                      key={cat.key}
                      style={({ pressed }) => [
                        styles.presetChip,
                        active && styles.presetChipActive,
                        pressed && { opacity: 0.85 },
                      ]}
                      onPress={() =>
                        void updateNotificationPrefs({
                          categories: {
                            ...notificationPrefs.categories,
                            [cat.key]: !active,
                          },
                        })
                      }
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          active && styles.presetChipTextActive,
                        ]}
                      >
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.previewBar}>
                <Text style={styles.previewText} numberOfLines={2}>
                  Sound: {notificationPrefs.soundEnabled ? "On" : "Muted"} · Vibration:{" "}
                  {notificationPrefs.vibrationEnabled ? "On" : "Off"} · Grouping:{" "}
                  {notificationPrefs.groupingWindowMs / 1000}s
                </Text>
                <Pressable
                  style={({ pressed }) => [
                    styles.testSoundBtn,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => void previewMobileNotificationSound()}
                  accessibilityRole="button"
                  accessibilityLabel="Test notification sound"
                >
                  <Text style={styles.testSoundBtnText}>Test</Text>
                </Pressable>
              </View>
            </Card>
          </View>

          {/* 3. Language Preference */}
          <View style={styles.sectionBlock}>
            <SectionHeader title={t("settings.language")} />
            <Card>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                  <Globe size={18} color={colors.primary} />
                </View>
                <Text
                  style={[
                    styles.cardSubtitle,
                    { lineHeight: lineHeightFor(lang, 13) },
                  ]}
                >
                  App Language
                </Text>
              </View>

              <View style={styles.langList}>
                <Pressable
                  style={({ pressed }) => [
                    styles.langOptionRow,
                    lang === "en" && styles.langOptionRowActive,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => setLang("en")}
                  accessibilityRole="button"
                  accessibilityState={{ selected: lang === "en" }}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      lang === "en" && styles.langOptionTextActive,
                    ]}
                  >
                    English
                  </Text>
                  {lang === "en" ? (
                    <View style={styles.langCheckCircle}>
                      <Check size={14} color={colors.textOnPrimary} />
                    </View>
                  ) : null}
                </Pressable>

                <Pressable
                  style={({ pressed }) => [
                    styles.langOptionRow,
                    lang === "my" && styles.langOptionRowActive,
                    pressed && { opacity: 0.85 },
                  ]}
                  onPress={() => setLang("my")}
                  accessibilityRole="button"
                  accessibilityState={{ selected: lang === "my" }}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      lang === "my" && styles.langOptionTextActive,
                      { lineHeight: lineHeightFor("my", 15) },
                    ]}
                  >
                    မြန်မာ
                  </Text>
                  {lang === "my" ? (
                    <View style={styles.langCheckCircle}>
                      <Check size={14} color={colors.textOnPrimary} />
                    </View>
                  ) : null}
                </Pressable>
              </View>
            </Card>
          </View>

          {/* 4. Account & Sign Out */}
          <View style={styles.sectionBlock}>
            <SectionHeader title="Account" />
            <Card>
              <View style={styles.cardHeaderRow}>
                <View style={[styles.iconBox, { backgroundColor: colors.successBg }]}>
                  <ShieldCheck size={18} color={colors.success} />
                </View>
                <Text style={styles.cardSubtitle}>Active Session</Text>
              </View>

              <View style={styles.sessionBox}>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Name</Text>
                  <Text style={styles.kvValue}>{user?.name ?? "-"}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Email</Text>
                  <Text style={styles.kvValue}>{user?.email ?? "-"}</Text>
                </View>
                <View style={styles.kvRow}>
                  <Text style={styles.kvLabel}>Role</Text>
                  <Text style={[styles.kvValue, { color: colors.primary }]}>
                    {user?.role ?? "-"}
                  </Text>
                </View>
                <View style={[styles.kvRow, styles.kvRowLast]}>
                  <Text style={styles.kvLabel}>Server</Text>
                  <Text style={styles.kvValue} numberOfLines={1}>
                    {serverUrl}
                  </Text>
                </View>
              </View>

              <PrimaryButton
                title={t("settings.logout")}
                variant="danger"
                onPress={() => setLogoutModalVisible(true)}
                icon={<LogOut size={18} color={colors.danger} />}
              />
            </Card>
          </View>
        </View>
      </ScrollView>

      <ConfirmDialogModal
        visible={logoutModalVisible}
        title={t("settings.logout")}
        message="Sign out of your HRMS account? Works instantaneously even if the server is offline."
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
  sectionBlock: {
    marginTop: spacing.lg,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  cardSubtitle: {
    fontSize: 13.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  urlFieldWrap: {
    marginBottom: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
    marginBottom: 8,
    marginTop: spacing.sm,
  },
  presetsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  presetChip: {
    flex: 1,
    minWidth: 74,
    minHeight: 40,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  presetChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  presetChipText: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  presetChipTextActive: {
    color: colors.textOnPrimary,
  },
  feedbackBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  feedbackOk: {
    backgroundColor: colors.successBg,
  },
  feedbackErr: {
    backgroundColor: colors.dangerBg,
  },
  feedbackText: {
    flex: 1,
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
  },
  buttonRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  resetRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: spacing.sm,
    minHeight: touch.min - 4,
  },
  resetText: {
    fontSize: 12.5,
    color: colors.textSecondary,
    fontFamily: fontFamily.semibold,
  },
  prefRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: touch.min,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  prefRowLast: {
    borderBottomWidth: 0,
    marginBottom: spacing.xs,
  },
  prefLabel: {
    fontSize: 14,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  segmentedRow: {
    flexDirection: "row",
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
  },
  segmentBtnText: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  segmentBtnTextActive: {
    color: colors.textOnPrimary,
  },
  previewBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  previewText: {
    flex: 1,
    fontSize: 11.5,
    fontFamily: fontFamily.medium,
    color: colors.textSecondary,
  },
  testSoundBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  testSoundBtnText: {
    color: colors.textOnPrimary,
    fontSize: 12.5,
    fontFamily: fontFamily.bold,
  },
  langList: {
    gap: spacing.sm,
  },
  langOptionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 52,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  langOptionRowActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  langOptionText: {
    fontSize: 15,
    fontFamily: fontFamily.semibold,
    color: colors.textPrimary,
  },
  langOptionTextActive: {
    fontFamily: fontFamily.bold,
    color: colors.primary,
  },
  langCheckCircle: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sessionBox: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  kvRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.md,
  },
  kvRowLast: {
    borderBottomWidth: 0,
  },
  kvLabel: {
    fontSize: 12.5,
    color: colors.textSecondary,
    fontFamily: fontFamily.medium,
  },
  kvValue: {
    fontSize: 13,
    color: colors.textPrimary,
    fontFamily: fontFamily.semibold,
    flex: 1,
    textAlign: "right",
  },
});
