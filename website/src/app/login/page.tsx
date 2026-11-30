import { Suspense } from "react";
import { Sparkles, ShieldCheck } from "lucide-react";
import { getPublicSettings } from "@/lib/settings";
import { LoginForm } from "@/components/shared/login-form";
import { LanguageToggleClient } from "@/components/shared/language-toggle-client";
import { getServerLang, makeT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const s = await getPublicSettings();
  const siteName = s.siteName || "HRMS Pro";
  const bg = s.loginBgUrl || "";
  const lang = await getServerLang();
  const t = makeT(lang);
  const mm = lang === "my";

  return (
    <main className="grid min-h-dvh w-full overflow-hidden bg-background lg:grid-cols-[1.08fr_1fr]">
      {/* ── Left: ink brand panel (desktop only) ── */}
      <section className="login-split relative hidden flex-col justify-between overflow-hidden p-10 text-white xl:p-12 lg:flex">
        {bg ? (
          <>
            <img src={bg} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-black/65" />
          </>
        ) : (
          <>
            <div className="login-grid pointer-events-none absolute inset-0" aria-hidden />
            <div
              className="login-glow pointer-events-none absolute -bottom-40 -left-24 h-[34rem] w-[34rem] rounded-full blur-2xl"
              aria-hidden
            />
          </>
        )}

        {/* Brand tile */}
        <div className="relative z-10">
          {s.bigLogoUrl && s.bigLogoUrl !== "/logo.svg" ? (
            <img
              src={s.bigLogoUrl}
              alt={`${siteName} logo`}
              className="h-13 w-13 rounded-xl bg-white/10 object-contain p-1.5 backdrop-blur"
            />
          ) : (
            <div className="login-tile flex h-13 w-13 items-center justify-center rounded-xl shadow-lg shadow-black/40">
              <Sparkles className="h-6 w-6 text-white" aria-hidden />
            </div>
          )}
        </div>

        {/* Headline + badges */}
        <div className="relative z-10 max-w-lg">
          <h1 className={`text-5xl font-bold tracking-tight xl:text-[3.25rem] ${mm ? "mm-text" : ""}`}>
            {t("login.welcome")}
          </h1>
          <p className={`mt-4 text-lg text-white/70 ${mm ? "mm-text" : ""}`}>{t("login.accessSystem")}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm text-white/85 ${mm ? "mm-text" : ""}`}
            >
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
              {t("login.secureAccess")}
            </span>
            <span
              className={`inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-white ${mm ? "mm-text" : ""}`}
            >
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              {siteName} · {t("login.brandPill")}
            </span>
          </div>
        </div>

        {/* Footer */}
        <p className="relative z-10 text-sm text-white/45">© {new Date().getFullYear()} {siteName}</p>
      </section>

      {/* ── Right: sign-in panel ── */}
      <section className="relative flex flex-col items-center justify-center px-4 py-10 sm:px-8">
        {/* Mobile compact brand header */}
        <div className="mb-8 flex flex-col items-center text-center lg:hidden">
          {s.bigLogoUrl && s.bigLogoUrl !== "/logo.svg" ? (
            <img
              src={s.bigLogoUrl}
              alt={`${siteName} logo`}
              className="login-tile h-13 w-13 rounded-xl object-contain p-1.5"
            />
          ) : (
            <div className="login-tile flex h-13 w-13 items-center justify-center rounded-xl shadow-lg">
              <Sparkles className="h-6 w-6 text-white" aria-hidden />
            </div>
          )}
          <h1 className={`mt-4 text-2xl font-bold tracking-tight ${mm ? "mm-text" : ""}`}>
            {t("login.welcome")}
          </h1>
          <p className={`mt-1 text-sm text-muted-foreground ${mm ? "mm-text" : ""}`}>
            {t("login.accessSystem")}
          </p>
        </div>

        {/* Sign-in card */}
        <div className="glass-card w-full max-w-[440px] rounded-2xl border p-6 shadow-[0_1px_2px_rgb(16_24_40/0.04),0_18px_50px_-12px_rgb(16_24_40/0.14)] sm:p-9">
          <div className="mb-7 flex items-start justify-end">
            <LanguageToggleClient variant="login" />
          </div>

          <div className="mb-7">
            <h2 className={`text-[1.75rem] font-bold tracking-tight ${mm ? "mm-text" : ""}`}>
              {t("login.signIn")}
            </h2>
            <p className={`mt-1.5 text-sm text-muted-foreground ${mm ? "mm-text" : ""}`}>
              {t("login.accessSystem")}
            </p>
          </div>

          <Suspense fallback={<div className="h-48 animate-pulse rounded-lg bg-muted/40" />}>
            <LoginForm />
          </Suspense>
        </div>

        <p className={`mt-6 text-xs text-muted-foreground lg:hidden ${mm ? "mm-text" : ""}`}>
          © {new Date().getFullYear()} {siteName}
        </p>
      </section>
    </main>
  );
}
