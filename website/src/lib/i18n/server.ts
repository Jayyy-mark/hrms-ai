// Server-side language helpers (for server components).
import { cookies } from "next/headers";
import { translate, pickBi, type Lang } from "./registry";

export type { Lang };

export async function getServerLang(): Promise<Lang> {
  const store = await cookies();
  return store.get("hrms-lang")?.value === "my" ? "my" : "en";
}

/** Sync t() bound to a language — for server components. */
export function makeT(lang: Lang) {
  return (key: string) => translate(lang, key);
}

export function serverBi(lang: Lang, en?: string | null, my?: string | null) {
  return pickBi(lang, en, my);
}
