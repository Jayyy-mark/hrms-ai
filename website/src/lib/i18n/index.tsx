"use client";

// Client-side i18n hooks + helpers.
import { useCallback } from "react";
import { cn } from "@/lib/utils";
import { useLang } from "./context";
import { translate, pickBi, navKeyFromHref, type Lang } from "./registry";

export function useT() {
  const { lang, setLang } = useLang();

  const t = useCallback((key: string) => translate(lang, key), [lang]);
  const bi = useCallback(
    (en?: string | null, my?: string | null) => pickBi(lang, en, my),
    [lang]
  );

  return { t, bi, lang, setLang, isMy: lang === "my" };
}

export type { Lang };

/**
 * Renders a translated string. Burmese output automatically gets the
 * `.mm-text` treatment (Myanmar font stack + slightly smaller size).
 */
export function T({ k, className }: { k: string; className?: string }) {
  const { t, lang } = useT();
  const text = t(k);
  if (lang === "my") return <span className={cn("mm-text", className)}>{text}</span>;
  return <span className={className}>{text}</span>;
}

export { navKeyFromHref };
