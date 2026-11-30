import { cn } from "@/lib/utils";

// Detects Myanmar (Burman) Unicode block: Myanmar, extended A/B, Shan/Karen etc.
const MYANMAR_REGEX = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]/;

export function isMyanmarText(text: string): boolean {
  return MYANMAR_REGEX.test(text);
}

/**
 * Wraps Myanmar-script text in a span that uses the Myanmar font stack
 * with a slightly smaller font size (see globals.css `.mm-text`).
 * Latin text passes through untouched.
 */
export function MmText({ children, className }: { children: string; className?: string }) {
  if (!isMyanmarText(children)) return <>{children}</>;
  return <span className={cn("mm-text", className)}>{children}</span>;
}
