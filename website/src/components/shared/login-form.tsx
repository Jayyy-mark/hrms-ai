"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Loader2, Eye, EyeOff, AlertCircle, ShieldCheck, UserCog, Users } from "lucide-react";

const REMEMBER_KEY = "hrms-remembered-email";

const DEMO_ACCOUNTS = [
  { key: "superadmin", email: "superadmin@hrms.local", password: "Super@123", Icon: ShieldCheck },
  { key: "admin", email: "admin@hrms.local", password: "Admin@123", Icon: UserCog },
  { key: "user", email: "user@hrms.local", password: "User@123", Icon: Users },
] as const;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useT();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

  const schema = z.object({
    email: z.string().min(1, t("login.email")).email("Enter a valid email"),
    password: z.string().min(1, t("login.password")),
  });
  type FormValues = z.infer<typeof schema>;

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: "", password: "" },
  });

  // Prefill the remembered email (via RHF reset — never clobbers typed input).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) {
        reset((vals) => ({ ...vals, email: vals.email || saved }));
      }
    } catch {
      // storage unavailable — ignore
    }
  }, [reset]);

  async function onSubmit(values: FormValues) {
    setServerError(null);
    try {
      try {
        if (remember) {
          localStorage.setItem(REMEMBER_KEY, values.email);
        } else {
          localStorage.removeItem(REMEMBER_KEY);
        }
      } catch {
        // storage unavailable — ignore
      }
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error ?? "Login failed. Please try again.");
        return;
      }
      const next = params.get("next");
      router.push(next && next.startsWith("/dashboard") ? next : "/dashboard");
      router.refresh();
    } catch {
      setServerError("Network error. Please check your connection.");
    }
  }

  function fillDemo(email: string, password: string) {
    setValue("email", email, { shouldValidate: false });
    setValue("password", password, { shouldValidate: false });
    setServerError(null);
  }

  return (
    <div className="space-y-5">
      {serverError ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-[13px] font-semibold">
            {t("login.email")}
          </Label>
          <Input
            id="email"
            type="email"
            placeholder="you@company.com"
            autoComplete="email"
            className="h-11"
            {...register("email")}
          />
          {errors.email ? <p className="text-xs text-destructive">{errors.email.message}</p> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-[13px] font-semibold">
            {t("login.password")}
          </Label>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              placeholder="••••••••"
              autoComplete="current-password"
              className="h-11 pr-10"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password ? <p className="text-xs text-destructive">{errors.password.message}</p> : null}
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-foreground">
          <Checkbox
            checked={remember}
            onCheckedChange={(v) => setRemember(v === true)}
            className="h-4 w-4"
            aria-label={t("login.rememberMe")}
          />
          {t("login.rememberMe")}
        </label>

        <Button
          type="submit"
          className="h-11 w-full bg-foreground text-[15px] font-semibold text-background hover:bg-foreground/90"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {t("login.signingIn")}
            </>
          ) : (
            t("login.signIn")
          )}
        </Button>
      </form>

      {/* Demo accounts — click a tile to fill its credentials */}
      <div className="rounded-xl border bg-muted/40 p-3">
        <p className="mb-2.5 text-center text-xs font-medium text-muted-foreground">
          <span className="mr-1 inline-block align-[-2px] text-primary">✦</span>
          {t("login.demoAccounts")} · {t("login.demoHint")}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {DEMO_ACCOUNTS.map(({ key, email, password, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => fillDemo(email, password)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-lg border bg-background px-2 py-3",
                "transition-colors hover:border-primary/50 hover:bg-accent/60"
              )}
            >
              <Icon className="mb-0.5 h-4 w-4 text-primary" aria-hidden />
              <span className="text-xs font-semibold">{key}</span>
              <span className="text-[11px] leading-none text-muted-foreground">{password}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
