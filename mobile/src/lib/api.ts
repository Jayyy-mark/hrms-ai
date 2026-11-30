import { Platform } from "react-native";
import { useSettingsStore, normalizeServerUrl } from "@/store/settings-store";
import { useAuthStore } from "@/store/auth-store";

function isPrivateLanHttpsUrl(url: string): boolean {
  return /^https:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?(\/|$)/i.test(
    url
  );
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getBaseUrl(): string {
  return useSettingsStore.getState().serverUrl;
}

export function resolveMediaUrl(pathOrUrl?: string | null): string | null {
  if (!pathOrUrl) return null;
  const base = getBaseUrl();
  if (/^https?:\/\//i.test(pathOrUrl)) {
    if (__DEV__ && Platform.OS !== "web" && base.startsWith("http://") && isPrivateLanHttpsUrl(pathOrUrl)) {
      return pathOrUrl.replace(/^https:\/\//i, "http://");
    }
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${base}${normalizedPath}`;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  customBaseUrl?: string;
  skipAuthRedirect?: boolean;
  timeoutMs?: number;
  _retriedAfterRefresh?: boolean;
};

// Single-flight refresh lock so concurrent 401s share one rotation request (prevents false replay detection)
let refreshInFlight: Promise<string | null> | null = null;

async function tryRefreshAccessToken(base: string): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;

  refreshInFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${base}/api/auth/refresh`, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Client-Type": "mobile",
        },
        body: JSON.stringify({ refreshToken }),
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { token?: string; refreshToken?: string };
      if (!json.token) return null;
      await useAuthStore.getState().setTokens(json.token, json.refreshToken ?? null);
      return json.token;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiFetch<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const base = options.customBaseUrl
    ? normalizeServerUrl(options.customBaseUrl)
    : getBaseUrl();
  const token = useAuthStore.getState().token;
  const url = `${base}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Client-Type": "mobile",
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers ?? {}),
  };

  let response: Response;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs ?? 12000);
  const buildFetchInit = (signal: AbortSignal): RequestInit => ({
    method: options.method ?? "GET",
    headers,
    signal,
    body: isFormData
      ? (options.body as FormData)
      : options.body !== undefined
      ? JSON.stringify(options.body)
      : undefined,
  });

  try {
    response = await fetch(url, buildFetchInit(controller.signal));
    useAuthStore.getState().setServerReachable(true);
  } catch (err) {
    // Only allow LAN HTTPS -> HTTP downgrade during local development (__DEV__)
    if (__DEV__ && Platform.OS !== "web" && isPrivateLanHttpsUrl(base)) {
      const httpBase = base.replace(/^https:\/\//i, "http://");
      const httpUrl = `${httpBase}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
      const fallbackController = new AbortController();
      const fallbackTimeoutId = setTimeout(() => fallbackController.abort(), 8000);
      try {
        response = await fetch(httpUrl, buildFetchInit(fallbackController.signal));
        useAuthStore.getState().setServerReachable(true);
        if (!options.customBaseUrl) {
          void useSettingsStore.getState().setServerUrl(httpBase);
        }
      } catch {
        useAuthStore.getState().setServerReachable(false);
        const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
        throw new ApiError(
          `Cannot reach server at ${base}${detail}. Check your Wi-Fi or Server URL in Settings.`,
          0
        );
      } finally {
        clearTimeout(fallbackTimeoutId);
      }
    } else {
      useAuthStore.getState().setServerReachable(false);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
      throw new ApiError(
        `Cannot reach server at ${base}${detail}. Check your connection or Server URL in Settings.`,
        0
      );
    }
  } finally {
    clearTimeout(timeoutId);
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    // Attempt single-flight refresh token rotation on 401 before clearing session
    if (response.status === 401 && !options.skipAuthRedirect && !options._retriedAfterRefresh) {
      const refreshedToken = await tryRefreshAccessToken(base);
      if (refreshedToken) {
        return apiFetch<T>(endpoint, { ...options, _retriedAfterRefresh: true });
      }
      await useAuthStore.getState().clearSession();
    }

    const errMsg =
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : `Request failed (${response.status})`;
    throw new ApiError(errMsg, response.status);
  }

  return data as T;
}

async function probePublicSettings(baseUrl: string): Promise<{
  ok: boolean;
  status?: number;
  companyName?: string;
  companyNameMy?: string;
  error?: string;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${baseUrl}/api/settings/public`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: `Server responded with HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as {
      settings?: { companyName?: string; companyNameMy?: string };
    };
    return {
      ok: true,
      companyName: json?.settings?.companyName ?? "HRMS Server",
      companyNameMy: json?.settings?.companyNameMy,
    };
  } catch (err) {
    const detail = err instanceof Error && err.message ? ` (${err.message})` : "";
    return {
      ok: false,
      error: `Unable to connect to ${baseUrl}${detail}.`,
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function testServerConnection(rawUrl: string): Promise<{
  ok: boolean;
  normalizedUrl: string;
  companyName?: string;
  companyNameMy?: string;
  note?: string;
  error?: string;
}> {
  const normalizedUrl = normalizeServerUrl(rawUrl);
  const primary = await probePublicSettings(normalizedUrl);
  if (primary.ok) {
    useAuthStore.getState().setServerReachable(true);
    return {
      ok: true,
      normalizedUrl,
      companyName: primary.companyName,
      companyNameMy: primary.companyNameMy,
    };
  }

  if (__DEV__ && Platform.OS !== "web" && isPrivateLanHttpsUrl(normalizedUrl)) {
    const httpFallbackUrl = normalizedUrl.replace(/^https:\/\//i, "http://");
    const fallback = await probePublicSettings(httpFallbackUrl);
    if (fallback.ok) {
      useAuthStore.getState().setServerReachable(true);
      return {
        ok: true,
        normalizedUrl: httpFallbackUrl,
        companyName: fallback.companyName,
        companyNameMy: fallback.companyNameMy,
        note: `Dev HTTPS certificate was untrusted; switched to ${httpFallbackUrl}.`,
      };
    }
  }

  useAuthStore.getState().setServerReachable(false);
  return {
    ok: false,
    normalizedUrl,
    error: `${primary.error ?? `Unable to connect to ${normalizedUrl}.`} Ensure the HRMS server is reachable.`,
  };
}
