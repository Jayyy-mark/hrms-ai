"use client";

// Language context — seeded from the server (cookie) so that SSR output and
// the client's first render always agree (no hydration mismatch).
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { Lang } from "./registry";

type LangCtxValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
};

const LangCtx = createContext<LangCtxValue>({ lang: "en", setLang: () => {} });

export function LangProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: React.ReactNode;
}) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    if (typeof document !== "undefined") {
      document.cookie = `hrms-lang=${next};path=/;max-age=31536000;samesite=lax`;
    }
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);

  return <LangCtx.Provider value={value}>{children}</LangCtx.Provider>;
}

export function useLang(): LangCtxValue {
  return useContext(LangCtx);
}
