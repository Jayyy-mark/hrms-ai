"use client";

import { useCallback, useEffect, useState } from "react";

export type GroupingWindowMs = 1000 | 3000 | 5000;

export type WebsiteNotificationPrefs = {
  soundEnabled: boolean;
  desktopEnabled: boolean;
  groupingWindowMs: GroupingWindowMs;
  categories: {
    assetRequests: boolean;
    leaveRequests: boolean;
    system: boolean;
  };
};

const STORAGE_KEY = "hrms_web_notification_prefs_v1";

const DEFAULT_PREFS: WebsiteNotificationPrefs = {
  soundEnabled: true,
  desktopEnabled: false,
  groupingWindowMs: 3000,
  categories: {
    assetRequests: true,
    leaveRequests: true,
    system: true,
  },
};

let currentPrefs: WebsiteNotificationPrefs = DEFAULT_PREFS;
let initialized = false;
const listeners = new Set<(p: WebsiteNotificationPrefs) => void>();

function loadFromStorage(): WebsiteNotificationPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<WebsiteNotificationPrefs>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === "boolean" ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
      desktopEnabled:
        typeof parsed.desktopEnabled === "boolean"
          ? parsed.desktopEnabled
          : DEFAULT_PREFS.desktopEnabled,
      groupingWindowMs:
        parsed.groupingWindowMs === 1000 ||
        parsed.groupingWindowMs === 3000 ||
        parsed.groupingWindowMs === 5000
          ? parsed.groupingWindowMs
          : 3000,
      categories: {
        assetRequests:
          parsed.categories?.assetRequests ?? DEFAULT_PREFS.categories.assetRequests,
        leaveRequests:
          parsed.categories?.leaveRequests ?? DEFAULT_PREFS.categories.leaveRequests,
        system: parsed.categories?.system ?? DEFAULT_PREFS.categories.system,
      },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function getWebsiteNotificationPrefs(): WebsiteNotificationPrefs {
  if (!initialized && typeof window !== "undefined") {
    initialized = true;
    currentPrefs = loadFromStorage();
  }
  return currentPrefs;
}

export function updateWebsiteNotificationPrefs(
  patch: Partial<WebsiteNotificationPrefs>
): WebsiteNotificationPrefs {
  const prev = getWebsiteNotificationPrefs();
  const next: WebsiteNotificationPrefs = {
    ...prev,
    ...patch,
    categories: {
      ...prev.categories,
      ...(patch.categories ?? {}),
    },
  };
  currentPrefs = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      // ignore
    }
  }
  return next;
}

export function useWebsiteNotificationPrefs() {
  const [prefs, setPrefs] = useState<WebsiteNotificationPrefs>(() =>
    getWebsiteNotificationPrefs()
  );

  useEffect(() => {
    setPrefs(getWebsiteNotificationPrefs());
    listeners.add(setPrefs);
    return () => {
      listeners.delete(setPrefs);
    };
  }, []);

  const update = useCallback((patch: Partial<WebsiteNotificationPrefs>) => {
    updateWebsiteNotificationPrefs(patch);
  }, []);

  return { prefs, update };
}
