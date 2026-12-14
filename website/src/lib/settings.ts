import { cache } from "react";
import { db } from "@/lib/db";

export const SETTING_DEFAULTS: Record<string, string> = {
  // Branding
  siteName: "HRMS Pro",
  siteNameMy: "",
  smallLogoUrl: "/logo.svg",
  bigLogoUrl: "/logo.svg",
  loginBgUrl: "",
  faviconUrl: "/logo.svg",
  // Appearance
  fontScale: "1",
  defaultTheme: "system", // light | dark | system
  // Theme style (Settings → Theme Colors)
   themePreset: "gold", // gold | violet | ocean | sunset | rose | slate | magenta | custom
  customAccent: "",         // hex like #D4A017 (used when themePreset = custom)
  cornerRadius: "round",    // sharp | soft | round | pill
  sidebarStyle: "light",    // light | dark | tinted
  // Localization
  defaultLang: "en", // en | my
  currency: "MMK",
  timezone: "Asia/Yangon",
  dateFormat: "DD/MM/YYYY",
  fiscalYearStart: "04-01",
  // Work policy
  workStartTime: "09:00",
  workEndTime: "17:30",
  lateGraceMinutes: "15",
  workDaysPerWeek: "5",
  // Company
  companyName: "Myanmar Technologies Co., Ltd",
  companyAddress: "Yangon, Myanmar",
  companyPhone: "",
  companyEmail: "",
  companyNrc: "",
  // Transport & Network Protocol (HTTP for internal/staging, HTTPS for production TLS)
  appProtocol: "http", // http | https
  publicBaseUrl: "",
  // Optional MCP AI Chatbot Integration (Website runs 100% standalone when disabled)
  mcpEnabled: "false",
  mcpMaintenanceMessage:
    "The HR AI Assistant is currently undergoing scheduled maintenance. Core HRMS services remain fully operational.",
  mcpChatbotUrl: "",
};

export type SettingsMap = Record<string, string>;

async function fetchSettings(): Promise<SettingsMap> {
  try {
    const rows = await db.setting.findMany();
    const map: SettingsMap = { ...SETTING_DEFAULTS };
    for (const row of rows) map[row.key] = row.value;
    return map;
  } catch (err) {
    console.warn("Failed to load settings from database, falling back to defaults:", err);
    return { ...SETTING_DEFAULTS };
  }
}

export const getSettings = cache(fetchSettings);

export async function getPublicSettings() {
  const s = await getSettings();
  return {
    siteName: s.siteName,
    siteNameMy: s.siteNameMy,
    bigLogoUrl: s.bigLogoUrl,
    smallLogoUrl: s.smallLogoUrl,
    loginBgUrl: s.loginBgUrl,
    fontScale: s.fontScale,
    defaultTheme: s.defaultTheme,
    themePreset: s.themePreset,
    cornerRadius: s.cornerRadius,
    sidebarStyle: s.sidebarStyle,
    currency: s.currency,
    appProtocol: s.appProtocol === "https" ? "https" : "http",
  };
}

export async function updateSettings(partial: Record<string, string>) {
  const entries = Object.entries(partial).filter(([key]) => key in SETTING_DEFAULTS);
  for (const [key, value] of entries) {
    await db.setting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }
  return fetchSettings();
}
