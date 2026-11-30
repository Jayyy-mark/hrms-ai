import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  AppState,
  StyleSheet,
} from "react-native";
import * as Notifications from "expo-notifications";
import { Stack, useRootNavigationState, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { Bell, X } from "lucide-react-native";
import { useSettingsStore } from "@/store/settings-store";
import { useAuthStore } from "@/store/auth-store";
import { syncAppSession, syncPublicBranding } from "@/lib/sync";
import {
  ensureMobileRealtimeConnected,
  startMobileRealtime,
  stopMobileRealtime,
  useMobileRealtime,
  type RealtimePayload,
} from "@/lib/realtime";
import {
  handleMobileIncomingNotification,
  initMobileNotifications,
  resetMobileNotificationBatcher,
  resolveMobileNotificationRoute,
  syncMobileAppBadge,
  type MobileSourceRoute,
} from "@/lib/notification-manager";
import { unloadMobileNotificationSound } from "@/lib/sound-manager";
import { ConnectionStatusBanner, ToastProvider } from "@/components/ui";
import { colors, shadow } from "@/theme/colors";
import { fontFamily, lineHeightFor, radius, spacing, touch } from "@/theme/typography";

// Apply Plus Jakarta Sans Regular as baseline font across all plain Text/TextInput elements
const textWithDefaults = Text as unknown as { defaultProps?: { style?: unknown } };
if (!textWithDefaults.defaultProps) textWithDefaults.defaultProps = {};
if (!textWithDefaults.defaultProps.style) {
  textWithDefaults.defaultProps.style = { fontFamily: "PlusJakartaSans_400Regular" };
}
const inputWithDefaults = TextInput as unknown as { defaultProps?: { style?: unknown } };
if (!inputWithDefaults.defaultProps) inputWithDefaults.defaultProps = {};
if (!inputWithDefaults.defaultProps.style) {
  inputWithDefaults.defaultProps.style = { fontFamily: "PlusJakartaSans_400Regular" };
}

function LiveBannerOverlay({
  banner,
  onPress,
  onDismiss,
}: {
  banner: { title: string; body?: string; type?: string };
  onPress: () => void;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  const lang = useSettingsStore((s) => s.lang);
  const isSuccess = banner.type === "SUCCESS";
  const isWarning = banner.type === "WARNING" || banner.type === "ERROR";

  return (
    <View style={[styles.toastWrap, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
      <Pressable
        style={({ pressed }) => [styles.toastCard, pressed && styles.toastCardPressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${banner.title}${banner.body ? `. ${banner.body}` : ""}`}
      >
        <View
          style={[
            styles.toastIconBox,
            {
              backgroundColor: isSuccess
                ? colors.successBg
                : isWarning
                ? colors.warningBg
                : colors.accentSoft,
            },
          ]}
        >
          <Bell
            size={18}
            color={
              isSuccess
                ? colors.success
                : isWarning
                ? colors.warning
                : colors.primary
            }
          />
        </View>
        <View style={styles.toastTextCol}>
          <Text
            style={[
              styles.toastTitle,
              { lineHeight: lineHeightFor(lang, 14) },
            ]}
            numberOfLines={1}
          >
            {banner.title}
          </Text>
          {banner.body ? (
            <Text
              style={[
                styles.toastBody,
                { lineHeight: lineHeightFor(lang, 12.5) },
              ]}
              numberOfLines={2}
            >
              {banner.body}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={onDismiss}
          style={({ pressed }) => [styles.toastDismissBtn, pressed && { opacity: 0.65 }]}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          hitSlop={6}
        >
          <X size={16} color={colors.textMuted} />
        </Pressable>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const router = useRouter();
  const segments = useSegments();
  const rootNavigationState = useRootNavigationState();

  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  const settingsHydrated = useSettingsStore((s) => s.hydrated);
  const hydrateSettings = useSettingsStore((s) => s.hydrate);
  const serverUrl = useSettingsStore((s) => s.serverUrl);

  const authHydrated = useAuthStore((s) => s.hydrated);
  const hydrateAuth = useAuthStore((s) => s.hydrate);
  const token = useAuthStore((s) => s.token);
  const unreadCount = useAuthStore((s) => s.unreadCount);

  const [liveBanner, setLiveBanner] = useState<{
    title: string;
    body?: string;
    type?: string;
    route: MobileSourceRoute;
  } | null>(null);
  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    hydrateSettings();
    hydrateAuth();
  }, [hydrateSettings, hydrateAuth]);

  useEffect(() => {
    void syncMobileAppBadge(unreadCount);
  }, [unreadCount]);

  // Handle tapping OS-level background notification
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = response.notification.request.content.data?.route as
        | MobileSourceRoute
        | undefined;
      if (route && useAuthStore.getState().token) {
        router.push(route);
      }
    });
    return () => sub.remove();
  }, [router]);

  // Fetch public branding whenever serverUrl changes
  useEffect(() => {
    if (!settingsHydrated) return;
    syncPublicBranding();
  }, [settingsHydrated, serverUrl]);

  // Real-time SSE connection + safety fallback sync while logged in
  useEffect(() => {
    if (!settingsHydrated || !authHydrated || !token) {
      stopMobileRealtime();
      resetMobileNotificationBatcher();
      void unloadMobileNotificationSound();
      return;
    }

    void initMobileNotifications();
    syncAppSession();
    startMobileRealtime();
    const interval = setInterval(syncAppSession, 20000);

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        ensureMobileRealtimeConnected();
        syncAppSession();
      }
    });

    return () => {
      clearInterval(interval);
      appStateSub.remove();
      stopMobileRealtime();
      resetMobileNotificationBatcher();
    };
  }, [settingsHydrated, authHydrated, token, serverUrl]);

  // Listen for incoming real-time notifications across all screens
  useMobileRealtime(
    "notification",
    useCallback((payload: RealtimePayload) => {
      syncAppSession();
      handleMobileIncomingNotification(payload, (p) => {
        if (p.title) {
          setLiveBanner({
            title: p.title,
            body: p.body,
            type: p.notificationType,
            route: resolveMobileNotificationRoute(p),
          });
          if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
          bannerTimerRef.current = setTimeout(() => {
            setLiveBanner(null);
          }, 4500);
        }
      });
    }, [])
  );

  const isReady = settingsHydrated && authHydrated && (fontsLoaded || Boolean(fontError));

  // Route guard based on authentication state (only after Stack & root navigation are mounted)
  useEffect(() => {
    if (!isReady || !rootNavigationState?.key) return;
    const inTabsGroup = segments[0] === "(tabs)";
    if (!token && inTabsGroup) {
      router.replace("/login");
    } else if (token && !inTabsGroup) {
      router.replace("/(tabs)/profile");
    }
  }, [isReady, rootNavigationState?.key, token, segments, router]);

  return (
    <SafeAreaProvider>
      <ToastProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="(tabs)" />
        </Stack>

        {!isReady ? (
          <View style={styles.splash}>
            <ActivityIndicator size="large" color={colors.accent} />
          </View>
        ) : null}

        {isReady && token ? <ConnectionStatusBanner /> : null}

        {isReady && liveBanner && token ? (
          <LiveBannerOverlay
            banner={liveBanner}
            onPress={() => {
              const target = liveBanner.route;
              setLiveBanner(null);
              router.push(target);
            }}
            onDismiss={() => setLiveBanner(null)}
          />
        ) : null}
      </ToastProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
  },
  toastWrap: {
    position: "absolute",
    top: 46,
    left: spacing.md,
    right: spacing.md,
    alignItems: "center",
    zIndex: 999,
  },
  toastCard: {
    width: "100%",
    maxWidth: 500,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.floating,
  },
  toastCardPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.99 }],
  },
  toastIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  toastTextCol: {
    flex: 1,
  },
  toastTitle: {
    fontSize: 14,
    fontFamily: fontFamily.bold,
    color: colors.textPrimary,
  },
  toastBody: {
    fontSize: 12.5,
    fontFamily: fontFamily.regular,
    color: colors.textSecondary,
    marginTop: 2,
  },
  toastDismissBtn: {
    width: touch.min - 8,
    height: touch.min - 8,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
