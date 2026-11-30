import * as Notifications from "expo-notifications";
import { AppState, Platform } from "react-native";
import type { RealtimePayload } from "@/lib/realtime";
import { useSettingsStore } from "@/store/settings-store";
import { playMobileNotificationAlert } from "@/lib/sound-manager";

export type MobileSourceRoute = "/(tabs)/assets" | "/(tabs)/attendance" | "/(tabs)/notifications";

let isNotificationsScreenOpen = false;
const notificationQueue: RealtimePayload[] = [];
let soundTimer: ReturnType<typeof setTimeout> | null = null;
const seenEventIds = new Set<string>();
let channelInitialized = false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: false, // Foreground banners are handled cleanly by LiveBannerOverlay
    shouldPlaySound: false,
    shouldSetBadge: true,
    shouldShowBanner: false,
    shouldShowList: false,
  }),
});

export async function initMobileNotifications(): Promise<void> {
  if (channelInitialized || Platform.OS === "web") return;
  channelInitialized = true;
  try {
    await Notifications.requestPermissionsAsync();
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("hrms-alerts", {
        name: "HRMS Alerts",
        importance: Notifications.AndroidImportance.HIGH,
        sound: "notification_song_s3.mp3",
        vibrationPattern: [0, 250, 150, 250],
        lightColor: "#2490E6",
      });
    }
  } catch {
    // ignore permission/channel errors on simulators/web
  }
}

export function setMobileNotificationsScreenOpen(open: boolean) {
  isNotificationsScreenOpen = open;
}

export function resolveMobileNotificationRoute(payload: {
  link?: string | null;
  category?: string;
  title?: string;
}): MobileSourceRoute {
  if (
    payload.category === "ASSET_REQUEST" ||
    payload.link?.includes("asset-requests") ||
    /\(REQ-\d+\)/i.test(payload.title ?? "") ||
    /asset|car|motorcycle|vehicle/i.test(payload.title ?? "")
  ) {
    return "/(tabs)/assets";
  }
  if (
    payload.category === "LEAVE_REQUEST" ||
    payload.link?.includes("leave") ||
    /leave/i.test(payload.title ?? "")
  ) {
    return "/(tabs)/attendance";
  }
  return "/(tabs)/notifications";
}

function isCategoryEnabled(payload: RealtimePayload): boolean {
  const { categories } = useSettingsStore.getState().notificationPrefs;
  if (payload.category === "ASSET_REQUEST") return categories.assetRequests;
  if (payload.category === "LEAVE_REQUEST") return categories.leaveRequests;
  return categories.system;
}

export async function syncMobileAppBadge(unreadCount: number): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Notifications.setBadgeCountAsync(Math.max(0, unreadCount));
  } catch {
    // ignore
  }
}

async function scheduleBackgroundLocalAlert(payload: RealtimePayload) {
  if (Platform.OS === "web") return;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: payload.title || "HRMS Alert",
        body: payload.body || "You have a new update.",
        sound: "notification_song_s3.mp3",
        data: {
          route: resolveMobileNotificationRoute(payload),
        },
      },
      trigger: null,
    });
  } catch {
    // ignore local notification failures
  }
}

/**
 * Handles an incoming realtime notification with deduplication, suppression,
 * and configurable sound batching (1 sound per 1s/3s/5s window).
 */
export function handleMobileIncomingNotification(
  payload: RealtimePayload,
  onShowForegroundBanner: (payload: RealtimePayload) => void
) {
  if (payload.action !== "CREATED" || payload.silent) return;

  const dedupeKey = payload.eventId || `${payload.id ?? ""}:${payload.timestamp}`;
  if (seenEventIds.has(dedupeKey)) return;
  seenEventIds.add(dedupeKey);
  if (seenEventIds.size > 200) {
    const first = seenEventIds.values().next().value;
    if (first) seenEventIds.delete(first);
  }

  if (!isCategoryEnabled(payload)) return;

  const prefs = useSettingsStore.getState().notificationPrefs;
  notificationQueue.push(payload);

  const isForeground = AppState.currentState === "active";

  if (!soundTimer) {
    if (isForeground) {
      void playMobileNotificationAlert({
        sound: prefs.soundEnabled && !isNotificationsScreenOpen,
        vibrate: prefs.vibrationEnabled && !isNotificationsScreenOpen,
      });
    } else if (prefs.bannerEnabled) {
      void scheduleBackgroundLocalAlert(payload);
    }

    soundTimer = setTimeout(() => {
      notificationQueue.length = 0;
      soundTimer = null;
    }, prefs.groupingWindowMs);
  }

  if (isForeground && prefs.bannerEnabled) {
    onShowForegroundBanner(payload);
  }
}

export function resetMobileNotificationBatcher() {
  if (soundTimer) {
    clearTimeout(soundTimer);
    soundTimer = null;
  }
  notificationQueue.length = 0;
}
