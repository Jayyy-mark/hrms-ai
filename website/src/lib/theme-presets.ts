// Theme style presets for Settings → Theme Colors.
// Values here mirror the CSS blocks in globals.css — a preset only needs to
// declare its brand hex; all tints/rings/chips re-derive via color-mix().
import type { Lang } from "@/lib/i18n/registry";

export type ThemePreset = {
  id: string;
  name: Record<Lang, string>;
  /** Brand color shown in the light theme. */
  swatch: string;
  /** Optional darker variant used for the swatch gradient. */
  swatchDeep?: string;
};

export const THEME_PRESETS: ThemePreset[] = [
  { id: "gold", name: { en: "Royal Gold", my: "ရွှေရောင်" }, swatch: "#D4A017", swatchDeep: "#7A5B0B" },
  { id: "humanline", name: { en: "Emerald Green", my: "မြ အစိမ်းရောင်" }, swatch: "#20A070", swatchDeep: "#0E6B44" },
  { id: "violet", name: { en: "Royal Violet", my: "တော်ဝင် ခရမ်းရောင်" }, swatch: "#6D4EF0", swatchDeep: "#3F2B9E" },
  { id: "ocean", name: { en: "Ocean Blue", my: "သမုဒ္ဒရာ အပြာရောင်" }, swatch: "#2878E8", swatchDeep: "#124A94" },
  { id: "sunset", name: { en: "Sunset Orange", my: "နေဝင်ချိန် လင်းနီရောင်" }, swatch: "#EA580C", swatchDeep: "#9A3412" },
  { id: "rose", name: { en: "Rose Pink", my: "နှင်းဆီ ပန်းရောင်" }, swatch: "#DB2777", swatchDeep: "#9D174D" },
  { id: "slate", name: { en: "Ink Slate", my: "မင်စာ မီးခိုရောင်" }, swatch: "#334155", swatchDeep: "#0F172A" },
  { id: "magenta", name: { en: "Classic Magenta", my: "မူလ မက်ဂန့်ရောင်" }, swatch: "#8B008B", swatchDeep: "#4A004A" },
];

export const PRESET_IDS = THEME_PRESETS.map((p) => p.id);

export function presetName(id: string, lang: Lang): string {
  if (id === "custom") return lang === "my" ? "စိတ်ကြိုက် အရောင်" : "Custom color";
  return THEME_PRESETS.find((p) => p.id === id)?.name[lang] ?? id;
}

export const RADIUS_OPTIONS = [
  { id: "sharp", label: { en: "Sharp", my: "ဖြောင့်" }, value: "0.375rem" },
  { id: "soft", label: { en: "Soft", my: "ပျော့ပျောင်း" }, value: "0.5rem" },
  { id: "round", label: { en: "Rounded", my: "အကွေး" }, value: "0.75rem" },
  { id: "pill", label: { en: "Pill", my: "ဘဲဥပုံ" }, value: "1rem" },
] as const;

export const RADIUS_IDS = RADIUS_OPTIONS.map((r) => r.id);
export type RadiusId = (typeof RADIUS_IDS)[number];

export const SIDEBAR_STYLES = [
  { id: "light", label: { en: "Light", my: "အလင်း" } },
  { id: "dark", label: { en: "Dark", my: "အမှောင့်" } },
  { id: "tinted", label: { en: "Tinted", my: "အရောင်ဖျော့" } },
] as const;

export const SIDEBAR_STYLE_IDS = SIDEBAR_STYLES.map((s) => s.id);
export type SidebarStyleId = (typeof SIDEBAR_STYLE_IDS)[number];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(v: string): boolean {
  return HEX_RE.test(v.trim());
}

/** Pick a safe preset id; falls back to the default kit theme. */
export function safePreset(v: string | undefined | null): string {
  if (v === "custom") return "custom";
  return PRESET_IDS.includes(v ?? "") ? (v as string) : "gold";
}

export function safeRadius(v: string | undefined | null): RadiusId {
  return (RADIUS_IDS as readonly string[]).includes(v ?? "") ? (v as RadiusId) : "round";
}

export function safeSidebarStyle(v: string | undefined | null): SidebarStyleId {
  return (SIDEBAR_STYLE_IDS as readonly string[]).includes(v ?? "") ? (v as SidebarStyleId) : "light";
}
