import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { type Language, translate, bilingual } from "@/i18n/translations";

const SERVER_URL_KEY = "hrms_mobile_server_url";
const LANG_KEY = "hrms_mobile_lang";
const NOTIF_PREFS_KEY = "hrms_mobile_notification_prefs_v1";
export const DEFAULT_SERVER_URL =
  process.env.EXPO_PUBLIC_API_URL?.trim() || "https://localhost";

export type GroupingWindowMs = 1000 | 3000 | 5000;

export type MobileNotificationPrefs = {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  bannerEnabled: boolean;
  groupingWindowMs: GroupingWindowMs;
  categories: {
    assetRequests: boolean;
    leaveRequests: boolean;
    system: boolean;
  };
};

export const DEFAULT_NOTIFICATION_PREFS: MobileNotificationPrefs = {
  soundEnabled: true,
  vibrationEnabled: true,
  bannerEnabled: true,
  groupingWindowMs: 3000,
  categories: {
    assetRequests: true,
    leaveRequests: true,
    system: true,
  },
};

export function normalizeServerUrl(raw: string): string {
  let cleaned = raw.trim();
  if (!cleaned) return DEFAULT_SERVER_URL;
  if (!/^https?:\/\//i.test(cleaned)) {
    cleaned = `http://${cleaned}`;
  }
  cleaned = cleaned.replace(/\/+$/, "");
  return cleaned;
}

type PublicBranding = {
  companyName: string;
  companyNameMy?: string;
  logoUrl?: string;
};

type SettingsState = {
  serverUrl: string;
  lang: Language;
  hydrated: boolean;
  branding: PublicBranding;
  notificationPrefs: MobileNotificationPrefs;
  hydrate: () => Promise<void>;
  setServerUrl: (url: string) => Promise<string>;
  setLang: (lang: Language) => Promise<void>;
  setBranding: (branding: PublicBranding) => void;
  updateNotificationPrefs: (patch: Partial<MobileNotificationPrefs>) => Promise<void>;
};

export const useSettingsStore = create<SettingsState>((set, get) => ({
  serverUrl: DEFAULT_SERVER_URL,
  lang: "en",
  hydrated: false,
  branding: {
    companyName: "HRMS Pro",
    companyNameMy: "HRMS Pro",
  },
  notificationPrefs: DEFAULT_NOTIFICATION_PREFS,

  hydrate: async () => {
    try {
      const [savedUrl, savedLang, savedNotifJson] = await Promise.all([
        AsyncStorage.getItem(SERVER_URL_KEY),
        AsyncStorage.getItem(LANG_KEY),
        AsyncStorage.getItem(NOTIF_PREFS_KEY),
      ]);
      let parsedPrefs = DEFAULT_NOTIFICATION_PREFS;
      if (savedNotifJson) {
        try {
          const p = JSON.parse(savedNotifJson) as Partial<MobileNotificationPrefs>;
          parsedPrefs = {
            soundEnabled: p.soundEnabled ?? DEFAULT_NOTIFICATION_PREFS.soundEnabled,
            vibrationEnabled: p.vibrationEnabled ?? DEFAULT_NOTIFICATION_PREFS.vibrationEnabled,
            bannerEnabled: p.bannerEnabled ?? DEFAULT_NOTIFICATION_PREFS.bannerEnabled,
            groupingWindowMs:
              p.groupingWindowMs === 1000 || p.groupingWindowMs === 3000 || p.groupingWindowMs === 5000
                ? p.groupingWindowMs
                : 3000,
            categories: {
              assetRequests:
                p.categories?.assetRequests ?? DEFAULT_NOTIFICATION_PREFS.categories.assetRequests,
              leaveRequests:
                p.categories?.leaveRequests ?? DEFAULT_NOTIFICATION_PREFS.categories.leaveRequests,
              system: p.categories?.system ?? DEFAULT_NOTIFICATION_PREFS.categories.system,
            },
          };
        } catch {
          parsedPrefs = DEFAULT_NOTIFICATION_PREFS;
        }
      }
      set({
        serverUrl: savedUrl ? normalizeServerUrl(savedUrl) : DEFAULT_SERVER_URL,
        lang: savedLang === "my" ? "my" : "en",
        notificationPrefs: parsedPrefs,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  setServerUrl: async (rawUrl: string) => {
    const normalized = normalizeServerUrl(rawUrl);
    set({ serverUrl: normalized });
    try {
      await AsyncStorage.setItem(SERVER_URL_KEY, normalized);
    } catch {
      // ignore storage failure
    }
    return normalized;
  },

  setLang: async (lang: Language) => {
    set({ lang });
    try {
      await AsyncStorage.setItem(LANG_KEY, lang);
    } catch {
      // ignore storage failure
    }
  },

  setBranding: (branding: PublicBranding) => {
    set({ branding });
  },

  updateNotificationPrefs: async (patch: Partial<MobileNotificationPrefs>) => {
    const prev = get().notificationPrefs;
    const next: MobileNotificationPrefs = {
      ...prev,
      ...patch,
      categories: {
        ...prev.categories,
        ...(patch.categories ?? {}),
      },
    };
    set({ notificationPrefs: next });
    try {
      await AsyncStorage.setItem(NOTIF_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
  },
}));

export function useTranslation() {
  const lang = useSettingsStore((s) => s.lang);
  const setLang = useSettingsStore((s) => s.setLang);
  return {
    lang,
    setLang,
    t: (key: string) => translate(lang, key),
    bi: (en?: string | null, my?: string | null) => bilingual(lang, en, my),
  };
}
