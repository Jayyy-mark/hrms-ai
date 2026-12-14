"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { ImageUploadField } from "@/components/shared/image-upload-field";
import { useToast } from "@/hooks/use-toast";
import { T, useT } from "@/lib/i18n";
import { FONT_SCALES } from "@/lib/constants";
import {
  THEME_PRESETS,
  RADIUS_OPTIONS,
  SIDEBAR_STYLES,
  isHexColor,
} from "@/lib/theme-presets";
import {
  Loader2,
  Save,
  Type,
  Palette,
  Building,
  Clock3,
  Globe2,
  ShieldCheck,
  Check,
  RotateCcw,
  Bot,
  KeyRound,
  Copy,
  AlertTriangle,
  Activity,
  Lock,
  Unlock,
} from "lucide-react";

type Settings = Record<string, string>;

// Maps FONT_SCALES values to i18n keys (hint % label stays untranslated).
const FONT_SCALE_LABEL_KEYS: Record<string, string> = {
  "0.9": "settings.scaleSmall",
  "1": "settings.scaleDefault",
  "1.1": "settings.scaleLarge",
  "1.2": "settings.scaleXL",
};

const LS_PRESET = "hrms-theme-preset";
const LS_ACCENT = "hrms-custom-accent";
const LS_RADIUS = "hrms-radius";
const LS_SIDEBAR = "hrms-sidebar-style";

type ThemeStyleState = {
  preset: string;
  customAccent: string;
  radius: string;
  sidebarStyle: string;
};

/** Push a theme style to the running page + persist it for this browser. */
function applyThemeStyle(next: Partial<ThemeStyleState>) {
  const el = document.documentElement;
  if (next.preset) {
    el.dataset.themePreset = next.preset;
    localStorage.setItem(LS_PRESET, next.preset);
  }
  if (next.customAccent !== undefined) {
    el.style.setProperty("--custom-accent", next.customAccent);
    localStorage.setItem(LS_ACCENT, next.customAccent);
  }
  if (next.radius) {
    el.dataset.radius = next.radius;
    localStorage.setItem(LS_RADIUS, next.radius);
  }
  if (next.sidebarStyle) {
    el.dataset.sidebarStyle = next.sidebarStyle;
    localStorage.setItem(LS_SIDEBAR, next.sidebarStyle);
  }
}

export function SettingsClient({ initialSettings, canEdit }: { initialSettings: Settings; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const { t, lang } = useT();
  const { setTheme } = useTheme();
  const [settings, setSettings] = useState<Settings>(initialSettings);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [previewScale, setPreviewScale] = useState(parseFloat(initialSettings.fontScale || "1"));

  // Theme style state — synced with what is actually applied on <html>
  const [theme, setThemeState] = useState<ThemeStyleState>({
    preset: initialSettings.themePreset || "gold",
    customAccent: (initialSettings.customAccent || "#D4A017").toUpperCase(),
    radius: initialSettings.cornerRadius || "round",
    sidebarStyle: initialSettings.sidebarStyle || "light",
  });

  useEffect(() => {
    const el = document.documentElement;
    const ca = el.style.getPropertyValue("--custom-accent");
    setThemeState({
      preset: el.dataset.themePreset || initialSettings.themePreset || "gold",
      customAccent: (ca || initialSettings.customAccent || "#D4A017").toUpperCase(),
      radius: el.dataset.radius || initialSettings.cornerRadius || "round",
      sidebarStyle: el.dataset.sidebarStyle || initialSettings.sidebarStyle || "light",
    });
  }, [initialSettings]);

  const d = settings;
  function set(key: string, value: string) {
    setSettings((prev) => ({ ...prev, [key]: value }));
  }

  async function save(keys: string[], label: string) {
    setSavingKey(label);
    try {
      const payload: Settings = {};
      for (const k of keys) payload[k] = settings[k] ?? "";
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      if (keys.includes("fontScale")) {
        document.documentElement.style.setProperty("--font-scale", settings.fontScale || "1");
      }
      if (keys.includes("defaultTheme")) {
        setTheme(settings.defaultTheme || "system");
      }
      toast({ title: t("settings.saved"), description: t("common.updated") });
      router.refresh();
    } finally {
      setSavingKey(null);
    }
  }

  const SaveButton = ({ keys, section }: { label: string; keys: string[]; section: string }) => (
    <Button onClick={() => save(keys, section)} disabled={!canEdit || savingKey === section}>
      {savingKey === section ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
      {t("common.save")}
    </Button>
  );

  const field = (key: string, label: string, placeholder = "", type = "text") => (
    <div className="space-y-1.5">
      <Label htmlFor={key}>{label}</Label>
      <Input
        id={key}
        type={type}
        value={d[key] ?? ""}
        placeholder={placeholder}
        disabled={!canEdit}
        onChange={(e) => set(key, e.target.value)}
      />
    </div>
  );

  /* ── Theme style handlers ── */
  function updateTheme(next: Partial<ThemeStyleState>) {
    setThemeState((prev) => {
      const merged = { ...prev, ...next };
      // Mirror into the settings draft so "Save" persists exactly what is shown.
      setSettings((s) => ({
        ...s,
        themePreset: merged.preset,
        customAccent: merged.customAccent,
        cornerRadius: merged.radius,
        sidebarStyle: merged.sidebarStyle,
      }));
      return merged;
    });
    applyThemeStyle(next);
  }

  function pickPreset(id: string) {
    const accent = theme.customAccent && isHexColor(theme.customAccent) ? theme.customAccent : "#D4A017";
    updateTheme({ preset: id, customAccent: id === "custom" ? accent : theme.customAccent });
  }

  function pickCustomColor(hex: string) {
    const normalized = hex.toUpperCase();
    updateTheme({ customAccent: normalized });
    if (isHexColor(normalized)) updateTheme({ preset: "custom", customAccent: normalized });
  }

  async function saveTheme() {
    if (!isHexColor(theme.customAccent) && theme.preset === "custom") {
      toast({ title: t("common.error"), description: "Invalid hex color", variant: "destructive" });
      return;
    }
    setSavingKey("theme");
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          settings: {
            themePreset: theme.preset,
            customAccent: theme.customAccent,
            cornerRadius: theme.radius,
            sidebarStyle: theme.sidebarStyle,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      // Keep this browser aligned with the saved site default.
      applyThemeStyle({
        preset: theme.preset,
        customAccent: theme.customAccent,
        radius: theme.radius,
        sidebarStyle: theme.sidebarStyle,
      });
      toast({ title: t("settings.saved"), description: t("common.updated") });
      router.refresh();
    } finally {
      setSavingKey(null);
    }
  }

  function resetTheme() {
    // Drop personal overrides — back to the site default (DB settings).
    localStorage.removeItem(LS_PRESET);
    localStorage.removeItem(LS_ACCENT);
    localStorage.removeItem(LS_RADIUS);
    localStorage.removeItem(LS_SIDEBAR);
    const el = document.documentElement;
    el.dataset.themePreset = initialSettings.themePreset || "gold";
    el.dataset.radius = initialSettings.cornerRadius || "round";
    el.dataset.sidebarStyle = initialSettings.sidebarStyle || "light";
    el.style.removeProperty("--custom-accent");
    setThemeState({
      preset: initialSettings.themePreset || "gold",
      customAccent: (initialSettings.customAccent || "#D4A017").toUpperCase(),
      radius: initialSettings.cornerRadius || "round",
      sidebarStyle: initialSettings.sidebarStyle || "light",
    });
    toast({ title: t("settings.resetDone"), description: t("common.updated") });
  }

  return (
    <Tabs defaultValue="theme" className="space-y-4">
      <TabsList className="flex h-auto w-full flex-wrap gap-1 justify-start">
        <TabsTrigger value="theme" className="gap-1.5"><Palette className="h-4 w-4" /> <T k="settings.tabTheme" /></TabsTrigger>
        <TabsTrigger value="branding" className="gap-1.5"><Building className="h-4 w-4" /> <T k="settings.tabBranding" /></TabsTrigger>
        <TabsTrigger value="appearance" className="gap-1.5"><Type className="h-4 w-4" /> <T k="settings.tabAppearance" /></TabsTrigger>
        <TabsTrigger value="work" className="gap-1.5"><Clock3 className="h-4 w-4" /> <T k="settings.tabWorkPolicy" /></TabsTrigger>
        <TabsTrigger value="localization" className="gap-1.5"><Globe2 className="h-4 w-4" /> <T k="settings.tabLocalization" /></TabsTrigger>
        <TabsTrigger value="mcp" className="gap-1.5"><Bot className="h-4 w-4" /> AI / MCP</TabsTrigger>
        <TabsTrigger value="security" className="gap-1.5"><ShieldCheck className="h-4 w-4" /> <T k="settings.tabSecurity" /></TabsTrigger>
      </TabsList>

      {/* ── Theme Colors: presets, custom accent, radius, sidebar style, mode ── */}
      <TabsContent value="theme" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-6">
          <div>
            <h3 className="font-semibold"><T k="settings.themeStyles" /></h3>
            <p className={`mt-1 text-sm text-muted-foreground ${lang === "my" ? "mm-text" : ""}`}>
              <T k="settings.themeStylesHint" />
            </p>
          </div>

          {/* Preset grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {THEME_PRESETS.map((p) => {
              const active = theme.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPreset(p.id)}
                  aria-pressed={active}
                  className={`group rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${
                    active ? "border-primary ring-2 ring-primary/40" : "border-border"
                  }`}
                >
                  {/* Mini preview: brand sidebar strip + pill + chart dots */}
                  <span className="mb-2.5 flex h-16 overflow-hidden rounded-lg border bg-background">
                    <span className="flex w-7 shrink-0 flex-col items-center gap-1.5 py-2" style={{ background: `color-mix(in srgb, ${p.swatch} 8%, #ffffff)` }}>
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.swatch }} />
                      <span className="h-1 w-3.5 rounded-full bg-black/10" />
                      <span className="h-1 w-3.5 rounded-full bg-black/10" />
                    </span>
                    <span className="flex flex-1 flex-col gap-1.5 p-2">
                      <span className="h-4 w-10 rounded" style={{ background: p.swatch }} />
                      <span className="h-1.5 w-full rounded-full bg-black/10" />
                      <span className="h-1.5 w-2/3 rounded-full bg-black/10" />
                      <span className="mt-auto flex gap-1">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.swatch }} />
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: p.swatchDeep ?? p.swatch }} />
                        <span className="h-1.5 w-1.5 rounded-full bg-black/20" />
                      </span>
                    </span>
                  </span>
                  <span className="flex items-center justify-between gap-1">
                    <span className="min-w-0 truncate text-sm font-medium">
                      {p.name[lang]}
                    </span>
                    {active ? (
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    ) : (
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full border" style={{ background: p.swatch }} aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}

            {/* Custom color card */}
            <button
              type="button"
              onClick={() => pickPreset("custom")}
              aria-pressed={theme.preset === "custom"}
              className={`group rounded-xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:shadow-md ${
                theme.preset === "custom" ? "border-primary ring-2 ring-primary/40" : "border-border"
              }`}
            >
              <span className="mb-2.5 flex h-16 items-center justify-center overflow-hidden rounded-lg border border-dashed bg-background">
                <span
                  className="h-9 w-9 rounded-full border-2 border-white shadow"
                  style={{ background: theme.customAccent || "#D4A017" }}
                />
              </span>
              <span className="flex items-center justify-between gap-1">
                <span className="min-w-0 truncate text-sm font-medium"><T k="settings.customColor" /></span>
                {theme.preset === "custom" ? (
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check className="h-3 w-3" aria-hidden="true" />
                  </span>
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-dashed" aria-hidden="true" />
                )}
              </span>
            </button>
          </div>

          {/* Custom color picker row */}
          <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
            <div>
              <h4 className="text-sm font-semibold"><T k="settings.customColor" /></h4>
              <p className={`mt-0.5 text-xs text-muted-foreground ${lang === "my" ? "mm-text" : ""}`}>
                <T k="settings.customColorHint" />
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="relative inline-flex cursor-pointer items-center" aria-label={t("settings.customColor")}>
                <input
                  type="color"
                  value={isHexColor(theme.customAccent) ? theme.customAccent : "#D4A017"}
                  onChange={(e) => pickCustomColor(e.target.value)}
                  className="h-10 w-14 cursor-pointer rounded-lg border bg-transparent p-1"
                  disabled={!canEdit}
                />
              </label>
              <Input
                aria-label="Hex color"
                value={theme.customAccent}
                onChange={(e) => pickCustomColor(e.target.value)}
                className="w-32 font-mono uppercase"
                placeholder="#D4A017"
              />
              <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm">
                <span className="h-4 w-4 rounded-full" style={{ background: theme.customAccent || "#D4A017" }} />
                <span className="text-xs text-muted-foreground">Aa</span>
                <span className="text-xs font-semibold" style={{ color: theme.customAccent || "#D4A017" }}>12%</span>
                <Button size="sm" className="h-7 px-3" style={{ background: theme.customAccent || "#D4A017", color: "#fff" }}>
                  Aa
                </Button>
              </div>
            </div>
          </div>

          <Separator />

          {/* Corner radius */}
          <div className="space-y-3">
            <h4 className="text-sm font-semibold"><T k="settings.cornerRadius" /></h4>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {RADIUS_OPTIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => updateTheme({ radius: r.id })}
                  className={`flex items-center justify-center gap-2 rounded-lg border p-3 text-sm transition-colors ${
                    theme.radius === r.id ? "border-primary bg-accent font-medium" : "hover:border-primary/40"
                  }`}
                >
                  <span className="h-4 w-6 border border-foreground/40" style={{ borderRadius: r.value }} />
                  {r.label[lang]}
                </button>
              ))}
            </div>
          </div>

          {/* Sidebar style */}
          <div className="space-y-3">
            <h4 className="text-sm font-semibold"><T k="settings.sidebarStyle" /></h4>
            <div className="grid grid-cols-3 gap-2">
              {SIDEBAR_STYLES.map((s) => {
                const previewBg =
                  s.id === "dark" ? "#121826" : s.id === "tinted" ? "color-mix(in srgb, var(--primary) 8%, #ffffff)" : "#ffffff";
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => updateTheme({ sidebarStyle: s.id })}
                    className={`rounded-lg border p-3 text-center text-sm transition-colors ${
                      theme.sidebarStyle === s.id ? "border-primary bg-accent font-medium" : "hover:border-primary/40"
                    }`}
                  >
                    <span
                      className="mx-auto mb-2 flex h-10 w-14 items-center justify-center gap-1 rounded-md border"
                      style={{ background: previewBg }}
                    >
                      <span className="h-3 w-3 rounded-full" style={{ background: "var(--primary)" }} />
                      <span className="h-1 w-6 rounded-full bg-black/15 dark:bg-white/20" />
                    </span>
                    {s.label[lang]}
                  </button>
                );
              })}
            </div>
          </div>

          <Separator />

          {/* Mode */}
          <div className="space-y-3">
            <h4 className="text-sm font-semibold"><T k="settings.mode" /></h4>
            <RadioGroup
              value={d.defaultTheme ?? "system"}
              onValueChange={(v) => set("defaultTheme", v)}
              disabled={!canEdit}
              className="grid grid-cols-3 gap-3"
            >
              {[
                { value: "light", key: "settings.themeLight" },
                { value: "dark", key: "settings.themeDark" },
                { value: "system", key: "settings.themeSystem" },
              ].map((o) => (
                <Label
                  key={o.value}
                  htmlFor={`theme-${o.value}`}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border p-3 font-normal hover:bg-accent/50"
                >
                  <RadioGroupItem value={o.value} id={`theme-${o.value}`} />
                  <T k={o.key} />
                </Label>
              ))}
            </RadioGroup>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-xs text-muted-foreground ${lang === "my" ? "mm-text" : ""}`}>
              <T k="settings.themeNote" />
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={resetTheme}>
                <RotateCcw className="mr-2 h-4 w-4" />
                <T k="settings.resetToDefault" />
              </Button>
              <Button onClick={saveTheme} disabled={!canEdit || savingKey === "theme"}>
                {savingKey === "theme" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                <T k="settings.saveAsDefault" />
              </Button>
            </div>
          </div>
        </div>
      </TabsContent>

      {/* ── Branding ── */}
      <TabsContent value="branding" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-6">
          <div className="grid gap-6 sm:grid-cols-2">
            {field("siteName", t("settings.siteName"), "HRMS Pro")}
            {field("siteNameMy", t("settings.siteNameMy"), "လုပ်သားစီမံခန့်ခွဲမှု စနစ်")}
          </div>
          <Separator />
          <div className="grid gap-6 md:grid-cols-2">
            <ImageUploadField
              label={t("settings.smallLogo")}
              description="Shown in the sidebar and top bar (square, transparent PNG/SVG recommended)"
              value={d.smallLogoUrl ?? ""}
              aspect="icon"
              disabled={!canEdit}
              onChange={(url) => set("smallLogoUrl", url)}
            />
            <ImageUploadField
              label={t("settings.bigLogo")}
              description="Shown on the login screen brand panel"
              value={d.bigLogoUrl ?? ""}
              disabled={!canEdit}
              onChange={(url) => set("bigLogoUrl", url)}
            />
            <ImageUploadField
              label={t("settings.loginBg")}
              description="Full-screen background for the sign-in page"
              value={d.loginBgUrl ?? ""}
              aspect="wide"
              disabled={!canEdit}
              onChange={(url) => set("loginBgUrl", url)}
            />
            <ImageUploadField
              label={t("settings.favicon")}
              description="Browser tab icon (.ico or PNG)"
              value={d.faviconUrl ?? ""}
              aspect="icon"
              disabled={!canEdit}
              onChange={(url) => set("faviconUrl", url)}
            />
          </div>
          <div className="flex justify-end">
            <SaveButton label="branding" keys={["siteName", "siteNameMy", "smallLogoUrl", "bigLogoUrl", "loginBgUrl", "faviconUrl"]} section="Branding" />
          </div>
        </div>

        <div className="glass-card rounded-xl p-6 space-y-4">
          <h3 className="font-semibold"><T k="settings.tabCompany" /></h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("companyName", "Company Name")}
            {field("companyEmail", t("common.email"), "hr@company.com", "email")}
            {field("companyPhone", t("common.phone"), "+95 1 234 5678")}
            {field("companyAddress", t("common.address"))}
            {field("companyNrc", "Company Registration No.")}
          </div>
          <div className="flex justify-end">
            <SaveButton label="company info" keys={["companyName", "companyEmail", "companyPhone", "companyAddress", "companyNrc"]} section="Company Info" />
          </div>
        </div>
      </TabsContent>

      {/* ── Appearance: font size control ── */}
      <TabsContent value="appearance" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-6">
          <div>
            <h3 className="font-semibold"><T k="settings.fontScale" /></h3>
            <p className="text-sm text-muted-foreground">
              Adjust the interface text size. Myanmar script automatically renders ~6% smaller for visual balance.
            </p>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Preview scale</span>
              <span className="font-medium">{Math.round(previewScale * 100)}%</span>
            </div>
            <Slider
              value={[previewScale]}
              min={0.85}
              max={1.25}
              step={0.05}
              disabled={!canEdit}
              onValueChange={(v) => {
                setPreviewScale(v[0]);
                document.documentElement.style.setProperty("--font-scale", String(v[0]));
              }}
              onValueCommit={(v) => set("fontScale", String(v[0]))}
            />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FONT_SCALES.map((f) => (
              <button
                key={f.value}
                type="button"
                disabled={!canEdit}
                onClick={() => {
                  setPreviewScale(parseFloat(f.value));
                  set("fontScale", f.value);
                  document.documentElement.style.setProperty("--font-scale", f.value);
                }}
                className={`rounded-lg border p-3 text-center transition-colors ${
                  (settings.fontScale ?? "1") === f.value
                    ? "border-primary bg-accent"
                    : "hover:border-primary/40"
                }`}
              >
                <p className="text-sm font-medium"><T k={FONT_SCALE_LABEL_KEYS[f.value] ?? f.label} /></p>
                <p className="text-xs text-muted-foreground">{f.hint}</p>
              </button>
            ))}
          </div>
          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="text-base">The quick brown fox jumps over the lazy dog — 1234567890</p>
            <p className="mm-text text-base">မြန်မာစာ စမ်းသပ်ကြောင်း — မင်္ဂလာပါ</p>
          </div>
          <div className="flex justify-end">
            <SaveButton label="font size" keys={["fontScale"]} section="Font Size" />
          </div>
        </div>
      </TabsContent>

      {/* ── Work policy ── */}
      <TabsContent value="work" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-4">
          <h3 className="font-semibold">Working Hours</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {field("workStartTime", "Work Start", "09:00")}
            {field("workEndTime", "Work End", "17:30")}
            {field("lateGraceMinutes", "Late Grace (minutes)", "15", "number")}
            {field("workDaysPerWeek", "Work Days / Week", "5", "number")}
          </div>
          <div className="flex justify-end">
            <SaveButton label="work policy" keys={["workStartTime", "workEndTime", "lateGraceMinutes", "workDaysPerWeek"]} section="Work Policy" />
          </div>
        </div>
      </TabsContent>

      {/* ── Localization ── */}
      <TabsContent value="localization" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-4">
          <h3 className="font-semibold">Regional Settings</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="currency">Currency</Label>
              <select
                id="currency"
                value={d.currency ?? "MMK"}
                disabled={!canEdit}
                onChange={(e) => set("currency", e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="MMK">MMK — Myanmar Kyat</option>
                <option value="USD">USD — US Dollar</option>
                <option value="SGD">SGD — Singapore Dollar</option>
                <option value="THB">THB — Thai Baht</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="timezone">Timezone</Label>
              <select
                id="timezone"
                value={d.timezone ?? "Asia/Yangon"}
                disabled={!canEdit}
                onChange={(e) => set("timezone", e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="Asia/Yangon">Asia/Yangon (MMT +6:30)</option>
                <option value="Asia/Bangkok">Asia/Bangkok (ICT +7)</option>
                <option value="Asia/Singapore">Asia/Singapore (SGT +8)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dateFormat">Date Format</Label>
              <select
                id="dateFormat"
                value={d.dateFormat ?? "DD/MM/YYYY"}
                disabled={!canEdit}
                onChange={(e) => set("dateFormat", e.target.value)}
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
            {field("fiscalYearStart", "Fiscal Year Start (MM-DD)", "04-01")}
          </div>
          <div className="flex justify-end">
            <SaveButton label="localization" keys={["currency", "timezone", "dateFormat", "fiscalYearStart"]} section="Localization" />
          </div>
        </div>
      </TabsContent>

      {/* ── AI / MCP Integration: master toggle, maintenance mode & OAuth2 client ── */}
      <TabsContent value="mcp" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="font-semibold flex items-center gap-2">
                <Bot className="h-4 w-4 text-primary" />
                MCP AI Chatbot Integration
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Control whether the optional MCP AI Assistant is active. When disabled, visitors to the Chatbot UI see a professional Maintenance screen while this HRMS website continues running standalone.
              </p>
            </div>
            <div className="flex items-center gap-2.5 rounded-lg border px-3 py-2">
              <Switch
                id="mcpEnabled"
                checked={d.mcpEnabled === "true"}
                disabled={!canEdit}
                onCheckedChange={(checked) => set("mcpEnabled", checked ? "true" : "false")}
              />
              <Label htmlFor="mcpEnabled" className="cursor-pointer text-sm font-medium">
                {d.mcpEnabled === "true" ? "Active (Enabled)" : "Maintenance (Off)"}
              </Label>
            </div>
          </div>

          <Separator />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="mcpMaintenanceMessage">Maintenance Screen Message</Label>
              <Input
                id="mcpMaintenanceMessage"
                value={d.mcpMaintenanceMessage ?? ""}
                disabled={!canEdit}
                onChange={(e) => set("mcpMaintenanceMessage", e.target.value)}
                placeholder="The HR AI Assistant is currently undergoing scheduled maintenance."
              />
            </div>
            {field("mcpChatbotUrl", "Chatbot UI URL (Optional)", "http://localhost:3001")}
          </div>

          <div className="pt-2">
            <McpOAuthPanel disabled={!canEdit} />
          </div>
          <div className="flex justify-end">
            <SaveButton
              label="mcp"
              keys={["mcpEnabled", "mcpMaintenanceMessage", "mcpChatbotUrl"]}
              section="MCP AI Integration"
            />
          </div>
        </div>
      </TabsContent>

      {/* ── Security: transport protocol (HTTP/HTTPS) & change password ── */}
      <TabsContent value="security" className="space-y-6">
        <div className="glass-card rounded-xl p-6 space-y-5">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              {(d.appProtocol ?? "http") === "https" ? (
                <Lock className="h-4 w-4 text-emerald-500" />
              ) : (
                <Unlock className="h-4 w-4 text-amber-500" />
              )}
              Transport Protocol (HTTP / HTTPS)
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose whether the website runs over plain HTTP (for internal LAN, testing, or initial Kubernetes setup) or HTTPS (production TLS). This controls session cookie security flags automatically.
            </p>
          </div>

          <RadioGroup
            value={d.appProtocol ?? "http"}
            onValueChange={(v) => set("appProtocol", v)}
            disabled={!canEdit}
            className="grid gap-3 sm:grid-cols-2"
          >
            <label
              htmlFor="proto-http"
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                (d.appProtocol ?? "http") === "http" ? "border-primary bg-accent/60" : "hover:border-primary/40"
              }`}
            >
              <RadioGroupItem value="http" id="proto-http" className="mt-0.5" />
              <div>
                <p className="text-sm font-medium">HTTP (`http://`)</p>
                <p className="text-xs text-muted-foreground">
                  Disables `Secure` flag on session cookies so logins work without TLS certificates (LAN / staging / initial K8s).
                </p>
              </div>
            </label>
            <label
              htmlFor="proto-https"
              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                d.appProtocol === "https" ? "border-primary bg-accent/60" : "hover:border-primary/40"
              }`}
            >
              <RadioGroupItem value="https" id="proto-https" className="mt-0.5" />
              <div>
                <p className="text-sm font-medium">HTTPS (`https://`)</p>
                <p className="text-xs text-muted-foreground">
                  Enforces `Secure` cookies (recommended for public production behind TLS Ingress or Nginx SSL).
                </p>
              </div>
            </label>
          </RadioGroup>

          {(d.appProtocol ?? "http") === "http" && (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                HTTP mode is active. Safe for local/private networks and initial Kubernetes testing; switch to <strong>HTTPS</strong> and enable TLS Ingress (`k8s/ingress-https.yaml`) before exposing to the public internet.
              </span>
            </div>
          )}

          <div className="max-w-lg">
            {field("publicBaseUrl", "Public Base URL (Optional)", "http://192.168.1.10 or https://hrms.company.com")}
          </div>

          <div className="flex justify-end">
            <SaveButton
              label="transport"
              keys={["appProtocol", "publicBaseUrl"]}
              section="Transport Protocol"
            />
          </div>
        </div>

        <ChangePasswordCard />
      </TabsContent>
    </Tabs>
  );
}

type OAuthTestStatus = {
  ok: boolean;
  mcpEnabled: boolean;
  clientExists: boolean;
  clientActive: boolean;
  scopesCount: number;
  lastUsedAt: string | null;
  message: string;
};

function McpOAuthPanel({ disabled }: { disabled: boolean }) {
  const { toast } = useToast();
  const [rotating, setRotating] = useState(false);
  const [testing, setTesting] = useState(false);
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [status, setStatus] = useState<OAuthTestStatus | null>(null);

  async function checkStatus(showToast = false) {
    setTesting(true);
    try {
      const res = await fetch("/api/mcp/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_oauth", clientId: "hr-mcp-production" }),
      });
      const data = await res.json();
      if (res.ok) {
        setStatus(data);
        if (showToast) {
          toast({
            title: data.ok ? "OAuth 2.0 Ready" : "OAuth Attention Needed",
            description: data.message,
            variant: data.ok ? "default" : "destructive",
          });
        }
      }
    } finally {
      setTesting(false);
    }
  }

  useEffect(() => {
    void checkStatus(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function rotate() {
    setRotating(true);
    try {
      const res = await fetch("/api/mcp/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: "hr-mcp-production", name: "HRMS MCP Production Server" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: "Error", description: data.error ?? "Failed to issue OAuth secret", variant: "destructive" });
        return;
      }
      setIssuedSecret(data.clientSecret ?? null);
      toast({ title: "OAuth Secret Issued", description: "Copy it into .env / Kubernetes secrets or run `npm run k8s:sync-oauth`." });
      void checkStatus(false);
    } finally {
      setRotating(false);
    }
  }

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied", description: `${label} copied to clipboard.` });
  }

  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <KeyRound className="h-4 w-4 text-primary" />
          <span>MCP OAuth 2.0 Client (`hr-mcp-production`)</span>
          {status && (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                status.ok
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
              }`}
            >
              {status.ok ? `Active · ${status.scopesCount} scopes` : status.clientExists ? "Needs MCP Enabled" : "Not Provisioned"}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => checkStatus(true)} disabled={testing}>
            {testing ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Activity className="mr-2 h-3.5 w-3.5" />}
            Test OAuth Setup
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={rotate} disabled={disabled || rotating}>
            {rotating ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <KeyRound className="mr-2 h-3.5 w-3.5" />}
            Issue / Rotate OAuth Secret
          </Button>
        </div>
      </div>

      {status && (
        <p className="text-xs text-muted-foreground">
          {status.message}
          {status.lastUsedAt ? ` · Last token issued: ${new Date(status.lastUsedAt).toLocaleString()}` : ""}
        </p>
      )}

      {!issuedSecret && (
        <p className="text-[11px] text-muted-foreground">
          Tip: If you deploy via <code className="rounded bg-muted px-1">npm run k8s:deploy</code> or <code className="rounded bg-muted px-1">npm run setup:all</code>, OAuth credentials are synced automatically — you only need &ldquo;Issue / Rotate&rdquo; when rotating secrets manually.
        </p>
      )}

      {issuedSecret && (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3.5 py-3 text-xs">
          <p className="font-semibold text-amber-800 dark:text-amber-300">
            Save this secret once and update your deployment (`mcp-server` / Kubernetes `hrms-secrets`):
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-background/80 p-2 font-mono text-[11px]">
              MCP_OAUTH_CLIENT_ID=hr-mcp-production{"\n"}MCP_OAUTH_CLIENT_SECRET={issuedSecret}
            </code>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-8 w-8 shrink-0"
              onClick={() =>
                copyText(
                  `MCP_OAUTH_CLIENT_ID=hr-mcp-production\nMCP_OAUTH_CLIENT_SECRET=${issuedSecret}`,
                  "OAuth env snippet"
                )
              }
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangePasswordCard() {
  const { toast } = useToast();
  const { t } = useT();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (next.length < 8) {
      toast({ title: "Password too short", description: "New password must be at least 8 characters.", variant: "destructive" });
      return;
    }
    if (next !== confirm) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: t("common.error"), description: data.error, variant: "destructive" });
        return;
      }
      toast({ title: t("common.updated"), description: "Your password has been updated." });
      setCurrent("");
      setNext("");
      setConfirm("");
    } finally {
      setSaving(false);
    }
  }

  const inputCls = (v: string, set: (s: string) => void, label: string, type = "password") => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input type={type} value={v} onChange={(e) => set(e.target.value)} />
    </div>
  );

  return (
    <div className="glass-card max-w-lg rounded-xl p-6 space-y-4">
      <div>
        <h3 className="font-semibold">Change Password</h3>
        <p className="text-sm text-muted-foreground">Update the password for your own account.</p>
      </div>
      {inputCls(current, setCurrent, "Current Password")}
      {inputCls(next, setNext, "New Password (min 8 characters)")}
      {inputCls(confirm, setConfirm, "Confirm New Password")}
      <Button onClick={submit} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
        Update Password
      </Button>
    </div>
  );
}
