import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { useSettingsStore } from "@/store/settings-store";

const TOKEN_KEY = "hrms_mobile_jwt_token";
const REFRESH_TOKEN_KEY = "hrms_mobile_refresh_token";
const USER_KEY = "hrms_mobile_user";

export type AuthEmployeeSummary = {
  id: string;
  employeeNo?: string;
  firstName?: string;
  lastName?: string;
  fullNameMy?: string | null;
  photoUrl?: string | null;
  department?: { name: string; nameMy?: string | null } | null;
  position?: { title: string; titleMy?: string | null } | null;
};

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  nameMy?: string | null;
  role: string;
  employeeId?: string | null;
  employee?: AuthEmployeeSummary | null;
};

async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.setItem(key, value);
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    await AsyncStorage.setItem(key, value);
  }
}

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return AsyncStorage.getItem(key);
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return AsyncStorage.getItem(key);
  }
}

async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    await AsyncStorage.removeItem(key);
    return;
  }
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    // ignore
  }
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // ignore
  }
}

type AuthState = {
  token: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  hydrated: boolean;
  unreadCount: number;
  serverReachable: boolean;
  hydrate: () => Promise<void>;
  setSession: (token: string, user: AuthUser, refreshToken?: string | null) => Promise<void>;
  setTokens: (token: string, refreshToken?: string | null) => Promise<void>;
  updateUser: (partial: Partial<AuthUser>) => Promise<void>;
  clearSession: () => Promise<void>;
  /** Instant offline-safe logout: clears local credentials immediately and revokes server session best-effort. */
  logout: () => Promise<void>;
  setUnreadCount: (count: number) => void;
  setServerReachable: (reachable: boolean) => void;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  refreshToken: null,
  user: null,
  hydrated: false,
  unreadCount: 0,
  serverReachable: true,

  hydrate: async () => {
    try {
      const [savedToken, savedRefresh, savedUserJson] = await Promise.all([
        secureGet(TOKEN_KEY),
        secureGet(REFRESH_TOKEN_KEY),
        secureGet(USER_KEY),
      ]);
      const parsedUser = savedUserJson ? (JSON.parse(savedUserJson) as AuthUser) : null;
      set({
        token: savedToken,
        refreshToken: savedRefresh,
        user: parsedUser,
        hydrated: true,
      });
    } catch {
      set({ token: null, refreshToken: null, user: null, hydrated: true });
    }
  },

  setSession: async (token: string, user: AuthUser, refreshToken?: string | null) => {
    set({
      token,
      user,
      refreshToken: refreshToken !== undefined ? refreshToken : get().refreshToken,
      serverReachable: true,
    });
    const writes: Promise<void>[] = [
      secureSet(TOKEN_KEY, token),
      secureSet(USER_KEY, JSON.stringify(user)),
    ];
    if (refreshToken) {
      writes.push(secureSet(REFRESH_TOKEN_KEY, refreshToken));
    }
    await Promise.all(writes);
  },

  setTokens: async (token: string, refreshToken?: string | null) => {
    set({
      token,
      ...(refreshToken !== undefined ? { refreshToken } : {}),
    });
    const writes: Promise<void>[] = [secureSet(TOKEN_KEY, token)];
    if (refreshToken) writes.push(secureSet(REFRESH_TOKEN_KEY, refreshToken));
    await Promise.all(writes);
  },

  updateUser: async (partial: Partial<AuthUser>) => {
    const current = get().user;
    if (!current) return;
    const next: AuthUser = { ...current, ...partial };
    set({ user: next });
    await secureSet(USER_KEY, JSON.stringify(next));
  },

  clearSession: async () => {
    set({ token: null, refreshToken: null, user: null, unreadCount: 0 });
    await Promise.all([
      secureDelete(TOKEN_KEY),
      secureDelete(REFRESH_TOKEN_KEY),
      secureDelete(USER_KEY),
    ]);
  },

  logout: async () => {
    // 1. Snapshot tokens & server URL BEFORE clearing local state
    const currentToken = get().token;
    const currentRefresh = get().refreshToken;
    const serverUrl = useSettingsStore.getState().serverUrl;

    // 2. Immediately clear local session so UI transitions to /login with ZERO network delay
    await get().clearSession();

    // 3. Fire-and-forget server revocation with a strict 2.5s timeout (never blocks offline logout)
    if (serverUrl && (currentToken || currentRefresh)) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      fetch(`${serverUrl}/api/auth/logout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {}),
        },
        body: JSON.stringify(currentRefresh ? { refreshToken: currentRefresh } : {}),
        signal: controller.signal,
      })
        .catch(() => {
          // Offline / unreachable server — local logout already succeeded cleanly
        })
        .finally(() => {
          clearTimeout(timer);
        });
    }
  },

  setUnreadCount: (count: number) => {
    set({ unreadCount: Math.max(0, count) });
  },

  setServerReachable: (reachable: boolean) => {
    if (get().serverReachable !== reachable) {
      set({ serverReachable: reachable });
    }
  },
}));
