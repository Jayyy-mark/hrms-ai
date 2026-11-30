"use client";

import type { RealtimePayload } from "@/lib/realtime-client";
import { getWebsiteNotificationPrefs } from "@/lib/notification-prefs";
import { playWebsiteNotificationSound } from "@/lib/sound-manager";

let isNotificationMenuOpen = false;
const notificationQueue: RealtimePayload[] = [];
let soundTimer: ReturnType<typeof setTimeout> | null = null;
const seenEventIds = new Set<string>();

export function setWebsiteNotificationMenuOpen(open: boolean) {
  isNotificationMenuOpen = open;
}

export function resolveWebsiteNotificationLink(payload: {
  link?: string | null;
  category?: string;
  title?: string;
}): string {
  if (payload.link) return payload.link;
  if (
    payload.category === "ASSET_REQUEST" ||
    /\(REQ-\d+\)/i.test(payload.title ?? "") ||
    /asset|car|motorcycle|vehicle/i.test(payload.title ?? "")
  ) {
    return "/dashboard/asset-requests";
  }
  if (payload.category === "LEAVE_REQUEST" || /leave/i.test(payload.title ?? "")) {
    return "/dashboard/leave";
  }
  if (payload.category === "ANNOUNCEMENT") {
    return "/dashboard/announcements";
  }
  return "/dashboard";
}

function isCategoryEnabled(payload: RealtimePayload): boolean {
  const { categories } = getWebsiteNotificationPrefs();
  if (payload.category === "ASSET_REQUEST") return categories.assetRequests;
  if (payload.category === "LEAVE_REQUEST") return categories.leaveRequests;
  return categories.system;
}

function showDesktopBatchNotification(firstPayload: RealtimePayload, onNavigate?: (link: string) => void) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  if (document.visibilityState === "visible") return;

  const targetLink = resolveWebsiteNotificationLink(firstPayload);
  const n = new Notification(firstPayload.title || "HRMS Notification", {
    body: firstPayload.body || "New update available",
    icon: "/logo.svg",
  });
  n.onclick = () => {
    window.focus();
    n.close();
    if (onNavigate) onNavigate(targetLink);
  };
}

/**
 * Handles an incoming realtime notification with deduplication, suppression,
 * and configurable sound batching (1 sound per 1s/3s/5s window).
 */
export function handleWebsiteIncomingNotification(
  payload: RealtimePayload,
  onNavigate?: (link: string) => void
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

  const prefs = getWebsiteNotificationPrefs();
  notificationQueue.push(payload);

  if (!soundTimer) {
    if (prefs.soundEnabled && !isNotificationMenuOpen) {
      void playWebsiteNotificationSound();
    }
    if (prefs.desktopEnabled) {
      showDesktopBatchNotification(payload, onNavigate);
    }
    soundTimer = setTimeout(() => {
      notificationQueue.length = 0;
      soundTimer = null;
    }, prefs.groupingWindowMs);
  }
}

export function resetWebsiteNotificationBatcher() {
  if (soundTimer) {
    clearTimeout(soundTimer);
    soundTimer = null;
  }
  notificationQueue.length = 0;
}
