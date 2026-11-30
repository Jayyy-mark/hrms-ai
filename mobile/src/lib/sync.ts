import { apiFetch } from "@/lib/api";
import { useAuthStore, type AuthUser } from "@/store/auth-store";
import { useSettingsStore } from "@/store/settings-store";

/**
 * Fetches public company branding from the configured HRMS server.
 */
export async function syncPublicBranding(): Promise<void> {
  try {
    const res = await apiFetch<{
      settings?: { companyName?: string; companyNameMy?: string; logoUrl?: string };
    }>("/api/settings/public", { skipAuthRedirect: true });
    if (res?.settings) {
      useSettingsStore.getState().setBranding({
        companyName: res.settings.companyName || "HRMS Pro",
        companyNameMy: res.settings.companyNameMy || res.settings.companyName || "HRMS Pro",
        logoUrl: res.settings.logoUrl,
      });
    }
  } catch {
    // Ignore offline/unreachable errors during background branding sync
  }
}

/**
 * Refreshes user session metadata, unread notification badge count, and branding.
 */
export async function syncAppSession(): Promise<void> {
  const token = useAuthStore.getState().token;
  await syncPublicBranding();

  if (!token) return;

  try {
    const [meRes, notifRes] = await Promise.all([
      apiFetch<{ user: AuthUser }>("/api/auth/me"),
      apiFetch<{ notifications: Array<{ isRead: boolean }>; unreadCount?: number }>(
        "/api/notifications?limit=30"
      ),
    ]);

    if (meRes?.user) {
      await useAuthStore.getState().updateUser(meRes.user);
    }

    if (notifRes) {
      const unread =
        typeof notifRes.unreadCount === "number"
          ? notifRes.unreadCount
          : (notifRes.notifications ?? []).filter((n) => !n.isRead).length;
      useAuthStore.getState().setUnreadCount(unread);
    }
  } catch {
    // Handled by apiFetch (401 clears session automatically)
  }
}
