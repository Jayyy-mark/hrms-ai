import React, { useState } from "react";
import {
  View,
  Text,
  Image,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  Server,
  ShieldCheck,
  UserCheck,
  Users,
  CheckCircle2,
  AlertCircle,
} from "lucide-react-native";
import { colors, palette, shadow } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch, type } from "@/theme/typography";
import {
  BottomSheetModal,
  FormField,
  PrimaryButton,
  SectionHeader,
  useToast,
} from "@/components/ui";
import { useSettingsStore, useTranslation, DEFAULT_SERVER_URL } from "@/store/settings-store";
import { useAuthStore, type AuthUser } from "@/store/auth-store";
import { apiFetch, testServerConnection } from "@/lib/api";
import { syncPublicBranding } from "@/lib/sync";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const APP_ICON = require("../assets/images/app-icon.jpg");

const DEMO_ROLES = [
  {
    key: "employee",
    title: "Employee",
    email: "user@hrms.local",
    password: "User@123",
    Icon: Users,
  },
  {
    key: "manager",
    title: "Manager",
    email: "kyaw.myint@hrms.local",
    password: "Emp@123456",
    Icon: UserCheck,
  },
  {
    key: "admin",
    title: "Admin / HR",
    email: "admin@hrms.local",
    password: "Admin@123",
    Icon: ShieldCheck,
  },
] as const;

export default function LoginScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const { t, lang, setLang } = useTranslation();
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const setServerUrl = useSettingsStore((s) => s.setServerUrl);
  const branding = useSettingsStore((s) => s.branding);
  const setSession = useAuthStore((s) => s.setSession);

  const [email, setEmail] = useState(__DEV__ ? "user@hrms.local" : "");
  const [password, setPassword] = useState(__DEV__ ? "User@123" : "");
  const [selectedRoleKey, setSelectedRoleKey] = useState<string>("employee");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Server URL quick modal state
  const [urlModalVisible, setUrlModalVisible] = useState(false);
  const [draftUrl, setDraftUrl] = useState(serverUrl);
  const [testingUrl, setTestingUrl] = useState(false);
  const [urlTestResult, setUrlTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const handleSelectRole = (item: (typeof DEMO_ROLES)[number]) => {
    setSelectedRoleKey(item.key);
    setEmail(item.email);
    setPassword(item.password);
    setErrorMsg(null);
  };

  const handleLogin = async () => {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg("Please enter both your email address and password.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{
        token: string;
        refreshToken?: string;
        user: AuthUser;
      }>("/api/auth/login", {
        method: "POST",
        body: { email: trimmedEmail, password, client: "mobile", device: Platform.OS },
        skipAuthRedirect: true,
      });

      if (!res?.token || !res?.user) {
        throw new Error("Invalid login response from server.");
      }

      await setSession(res.token, res.user, res.refreshToken ?? null);
      showToast({
        title: `Welcome back, ${res.user.name}`,
        variant: "success",
      });
      router.replace("/(tabs)/profile");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Login failed. Please try again.";
      setErrorMsg(msg);
      showToast({ title: "Sign in failed", message: msg, variant: "error" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestUrl = async () => {
    setTestingUrl(true);
    setUrlTestResult(null);
    const res = await testServerConnection(draftUrl);
    setDraftUrl(res.normalizedUrl);
    setTestingUrl(false);
    if (res.ok) {
      setUrlTestResult({
        ok: true,
        message: `Connected to ${res.companyName ?? "HRMS Server"} (${res.normalizedUrl})`,
      });
    } else {
      setUrlTestResult({
        ok: false,
        message: res.error ?? "Connection failed",
      });
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    try {
      await syncPublicBranding();
      const check = await testServerConnection(serverUrl);
      if (!check.ok && check.error) {
        setErrorMsg(check.error);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveUrl = async () => {
    const saved = await setServerUrl(draftUrl);
    setDraftUrl(saved);
    setUrlModalVisible(false);
    setErrorMsg(null);
  };

  const companyDisplay =
    lang === "my" ? branding.companyNameMy || branding.companyName : branding.companyName;

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.textOnPrimary}
              colors={[colors.accent, colors.primary]}
              progressBackgroundColor={colors.surface}
            />
          }
        >
          {/* Navy Header Band */}
          <View style={styles.heroBand}>
            <View style={styles.heroInner}>
              {/* Top Utility Chips */}
              <View style={styles.topBar}>
                <Pressable
                  style={({ pressed }) => [styles.topChip, styles.serverChip, pressed && styles.pressed]}
                  onPress={() => {
                    setDraftUrl(serverUrl);
                    setUrlTestResult(null);
                    setUrlModalVisible(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Configure server URL"
                >
                  <Server size={15} color={colors.textOnPrimary} />
                  <Text style={styles.topChipText} numberOfLines={1}>
                    {serverUrl}
                  </Text>
                </Pressable>

                <Pressable
                  style={({ pressed }) => [styles.topChip, pressed && styles.pressed]}
                  onPress={() => setLang(lang === "en" ? "my" : "en")}
                  accessibilityRole="button"
                  accessibilityLabel="Switch language"
                >
                  <Globe size={15} color={colors.textOnPrimary} />
                  <Text style={styles.topChipText}>{lang === "en" ? "EN" : "မြန်မာ"}</Text>
                </Pressable>
              </View>

              {/* Brand Emblem & Headline */}
              <View style={styles.brandBlock}>
                <View style={styles.logoFrame}>
                  <Image source={APP_ICON} style={styles.logoImg} resizeMode="cover" />
                </View>
                <Text
                  style={[styles.companyName, { lineHeight: lineHeightFor(lang, 13) }]}
                  numberOfLines={1}
                >
                  {companyDisplay}
                </Text>
                <Text style={[styles.welcomeTitle, { lineHeight: lineHeightFor(lang, 28) }]}>
                  {t("login.welcome")}
                </Text>
              </View>
            </View>
          </View>

          {/* White Rounded Form Sheet */}
          <View style={styles.sheetContainer}>
            <View style={styles.sheetInner}>
              {errorMsg ? (
                <View style={styles.errorBanner} accessibilityRole="alert">
                  <AlertCircle size={18} color={colors.danger} />
                  <Text
                    style={[styles.errorBannerText, { lineHeight: lineHeightFor(lang, 13.5) }]}
                  >
                    {errorMsg}
                  </Text>
                </View>
              ) : null}

              <FormField
                label={t("login.email")}
                value={email}
                onChangeText={setEmail}
                placeholder="user@hrms.local"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                leftIcon={<Mail size={18} color={colors.textSecondary} />}
              />

              <FormField
                label={t("login.password")}
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                leftIcon={<Lock size={18} color={colors.textSecondary} />}
                rightAccessory={
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                    style={({ pressed }) => [styles.eyeBtn, pressed && { opacity: 0.7 }]}
                  >
                    {showPassword ? (
                      <EyeOff size={19} color={colors.textSecondary} />
                    ) : (
                      <Eye size={19} color={colors.textSecondary} />
                    )}
                  </Pressable>
                }
              />

              <PrimaryButton
                title={t("login.signIn")}
                onPress={handleLogin}
                loading={submitting}
                variant="primary"
                style={styles.signInBtn}
              />

              {/* Demo Role Quick-Fill Chips */}
              <View style={styles.roleSection}>
                <SectionHeader title="Quick Fill" style={styles.roleHeader} />
                <View style={styles.roleRow}>
                  {DEMO_ROLES.map((item) => {
                    const IconComponent = item.Icon;
                    const isSelected = selectedRoleKey === item.key && email === item.email;
                    return (
                      <Pressable
                        key={item.key}
                        style={({ pressed }) => [
                          styles.roleChip,
                          isSelected && styles.roleChipSelected,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => handleSelectRole(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`Fill ${item.title} account`}
                      >
                        <IconComponent
                          size={15}
                          color={isSelected ? colors.primary : colors.textSecondary}
                        />
                        <Text
                          style={[
                            styles.roleChipText,
                            isSelected && styles.roleChipTextSelected,
                          ]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Pre-Login Server URL Bottom Sheet */}
      <BottomSheetModal
        visible={urlModalVisible}
        onClose={() => setUrlModalVisible(false)}
        title={t("settings.serverSection")}
      >
        <FormField
          label={t("login.serverConfig")}
          value={draftUrl}
          onChangeText={setDraftUrl}
          placeholder="http://localhost:3000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          leftIcon={<Server size={18} color={colors.textSecondary} />}
        />

        <View style={styles.presetRow}>
          {[
            { label: "Localhost :3000", url: DEFAULT_SERVER_URL },
            { label: "Android Emulator", url: "http://10.0.2.2:3000" },
          ].map((preset) => (
            <Pressable
              key={preset.url}
              style={({ pressed }) => [
                styles.presetChip,
                draftUrl === preset.url && styles.presetChipActive,
                pressed && styles.pressed,
              ]}
              onPress={() => {
                setDraftUrl(preset.url);
                setUrlTestResult(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Use ${preset.label}`}
            >
              <Text
                style={[
                  styles.presetChipText,
                  draftUrl === preset.url && styles.presetChipTextActive,
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {urlTestResult ? (
          <View
            style={[
              styles.testResultBox,
              urlTestResult.ok ? styles.testResultOk : styles.testResultErr,
            ]}
          >
            {urlTestResult.ok ? (
              <CheckCircle2 size={17} color={colors.success} />
            ) : (
              <AlertCircle size={17} color={colors.danger} />
            )}
            <Text
              style={[
                styles.testResultText,
                {
                  color: urlTestResult.ok ? colors.success : colors.danger,
                  lineHeight: lineHeightFor(lang, 13),
                },
              ]}
            >
              {urlTestResult.message}
            </Text>
          </View>
        ) : null}

        <View style={styles.modalBtnRow}>
          <PrimaryButton
            title={t("settings.testConnection")}
            onPress={handleTestUrl}
            loading={testingUrl}
            variant="secondary"
            style={styles.flex}
          />
          <PrimaryButton
            title={t("settings.saveUrl")}
            onPress={handleSaveUrl}
            variant="primary"
            style={styles.flex}
          />
        </View>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  heroBand: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  heroInner: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  topChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: touch.min,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: palette.white12,
    borderWidth: 1,
    borderColor: palette.white18,
  },
  serverChip: {
    flexShrink: 1,
    maxWidth: "72%",
  },
  topChipText: {
    color: colors.textOnPrimary,
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    flexShrink: 1,
  },
  brandBlock: {
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  logoFrame: {
    width: 68,
    height: 68,
    borderRadius: radius.lg,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: palette.white18,
    marginBottom: spacing.md,
    ...shadow.floating,
  },
  logoImg: {
    width: "100%",
    height: "100%",
  },
  companyName: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textOnPrimaryMuted,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: spacing.xs,
  },
  welcomeTitle: {
    ...type.display,
    color: colors.textOnPrimary,
    textAlign: "center",
  },
  sheetContainer: {
    flex: 1,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
  },
  sheetInner: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.dangerBg,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  errorBannerText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13.5,
    fontFamily: fontFamily.semibold,
  },
  eyeBtn: {
    width: touch.min,
    height: touch.min,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -spacing.sm,
  },
  signInBtn: {
    marginTop: spacing.sm,
  },
  roleSection: {
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  roleHeader: {
    marginBottom: spacing.sm,
  },
  roleRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  roleChip: {
    flex: 1,
    minHeight: touch.min,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
  },
  roleChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  roleChipText: {
    fontSize: 12.5,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  roleChipTextSelected: {
    color: colors.primary,
  },
  presetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  presetChip: {
    minHeight: touch.min,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
  },
  presetChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  presetChipText: {
    fontSize: 13,
    fontFamily: fontFamily.semibold,
    color: colors.textSecondary,
  },
  presetChipTextActive: {
    color: colors.primary,
  },
  testResultBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  testResultOk: {
    backgroundColor: colors.successBg,
  },
  testResultErr: {
    backgroundColor: colors.dangerBg,
  },
  testResultText: {
    flex: 1,
    fontSize: 13,
    fontFamily: fontFamily.semibold,
  },
  modalBtnRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  pressed: {
    opacity: 0.85,
  },
});
