// Merged dictionaries (server-safe: no React / client APIs).
import { commonDict } from "./dicts/common";
import { coreDict } from "./dicts/core";
import { payrollDict } from "./dicts/payroll";
import { recruitmentDict } from "./dicts/recruitment";
import { growthDict } from "./dicts/growth";
import { resourcesDict } from "./dicts/resources";
import { opsDict } from "./dicts/ops";
import { insightsDict } from "./dicts/insights";
import { profileDict } from "./dicts/profile";
import { systemDict } from "./dicts/system";

export type Lang = "en" | "my";

function merge(...dicts: Record<"en" | "my", Record<string, string>>[]) {
  const en: Record<string, string> = {};
  const my: Record<string, string> = {};
  for (const d of dicts) {
    Object.assign(en, d.en);
    Object.assign(my, d.my);
  }
  return { en, my };
}

export const DICTS = merge(
  commonDict,
  coreDict,
  payrollDict,
  recruitmentDict,
  growthDict,
  resourcesDict,
  opsDict,
  insightsDict,
  profileDict,
  systemDict
);

// Translate with explicit lang (usable on server and client).
export function translate(lang: Lang, key: string): string {
  return DICTS[lang]?.[key] ?? DICTS.en[key] ?? key;
}

// Pick between an English and a Myanmar DB field based on active language.
export function pickBi(lang: Lang, en?: string | null, my?: string | null): string {
  if (lang === "my" && my && my.trim().length > 0) return my;
  return en ?? "";
}

// href like /dashboard/audit-logs -> nav.auditLogs ; /dashboard -> nav.dashboard
export function navKeyFromHref(href: string): string {
  const slug = href === "/dashboard" ? "dashboard" : href.replace("/dashboard/", "").replaceAll("-", "");
  return `nav.${slug.charAt(0).toLowerCase()}${slug.slice(1)}`;
}
