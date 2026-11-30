import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { LangProvider } from "@/lib/i18n/context";
import { getServerLang } from "@/lib/i18n/server";
import { getSettings } from "@/lib/settings";
import { safePreset, safeRadius, safeSidebarStyle, isHexColor } from "@/lib/theme-presets";

export async function generateMetadata(): Promise<Metadata> {
  let siteName = "HRMS Pro";
  let favicon = "/logo.svg";
  try {
    const s = await getSettings();
    siteName = s.siteName || siteName;
    if (s.faviconUrl) favicon = s.faviconUrl;
  } catch {
    // DB not ready yet — fall back to defaults
  }
  return {
    title: { default: `${siteName} — HR Management`, template: `%s · ${siteName}` },
    description: "Complete Human Resource Management System — employees, attendance, leave, payroll and more.",
    icons: { icon: favicon },
  };
}

export const viewport: Viewport = {
  themeColor: "#C9971C",
  width: "device-width",
  initialScale: 1,
};

/**
 * Applies the visitor's personal theme style (stored in localStorage) before
 * first paint so there is no flash of the site default. Server-rendered
 * attributes on <html> carry the site-wide default set by admins in Settings.
 */
const THEME_BOOTSTRAP = `(function(){try{
var d=document.documentElement;
var p=localStorage.getItem("hrms-theme-preset");if(p)d.setAttribute("data-theme-preset",p);
var c=localStorage.getItem("hrms-custom-accent");if(c)d.style.setProperty("--custom-accent",c);
var r=localStorage.getItem("hrms-radius");if(r)d.setAttribute("data-radius",r);
var s=localStorage.getItem("hrms-sidebar-style");if(s)d.setAttribute("data-sidebar-style",s);
}catch(e){}})();`;

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  let fontScale = "1";
  let defaultTheme = "system";
  let themePreset = "gold";
  let customAccent = "";
  let cornerRadius = "round";
  let sidebarStyle = "light";
  let lang: "en" | "my" = "en";
  try {
    const s = await getSettings();
    fontScale = s.fontScale || "1";
    defaultTheme = s.defaultTheme || "system";
    themePreset = safePreset(s.themePreset);
    cornerRadius = safeRadius(s.cornerRadius);
    sidebarStyle = safeSidebarStyle(s.sidebarStyle);
    if (s.customAccent && isHexColor(s.customAccent)) customAccent = s.customAccent;
  } catch {
    // DB not ready
  }
  try {
    lang = await getServerLang();
  } catch {
    // no request context — default
  }

  const htmlStyle: Record<string, string> = { "--font-scale": fontScale };
  if (customAccent) htmlStyle["--custom-accent"] = customAccent;

  return (
    <html
      lang={lang}
      suppressHydrationWarning
      data-theme-preset={themePreset}
      data-radius={cornerRadius}
      data-sidebar-style={sidebarStyle}
      style={htmlStyle as React.CSSProperties}
    >
      <body className="antialiased bg-background text-foreground">
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }} />
        <ThemeProvider attribute="class" defaultTheme={defaultTheme} enableSystem disableTransitionOnChange>
          <LangProvider initialLang={lang}>
            {children}
            <Toaster />
          </LangProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
