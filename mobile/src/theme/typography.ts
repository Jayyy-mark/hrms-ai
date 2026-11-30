import type { TextStyle } from "react-native";

export const fontFamily = {
  regular: "PlusJakartaSans_400Regular",
  medium: "PlusJakartaSans_500Medium",
  semibold: "PlusJakartaSans_600SemiBold",
  bold: "PlusJakartaSans_700Bold",
  extrabold: "PlusJakartaSans_800ExtraBold",
} as const;

/**
 * Bundled Plus Jakarta Sans font tokens (backward-compatible export).
 * Using explicit fontFamily per weight without conflicting fontWeight ensures
 * crisp, consistent rendering across Android APKs, iOS, and Web.
 */
export const FONTS: Record<"regular" | "medium" | "semibold" | "bold" | "extrabold", TextStyle> = {
  regular: { fontFamily: fontFamily.regular },
  medium: { fontFamily: fontFamily.medium },
  semibold: { fontFamily: fontFamily.semibold },
  bold: { fontFamily: fontFamily.bold },
  extrabold: { fontFamily: fontFamily.extrabold },
};

export const type = {
  display: { fontSize: 28, fontFamily: fontFamily.extrabold, letterSpacing: -0.5 },
  title: { fontSize: 20, fontFamily: fontFamily.bold },
  headline: { fontSize: 17, fontFamily: fontFamily.semibold },
  body: { fontSize: 16, fontFamily: fontFamily.regular },
  bodyStrong: { fontSize: 16, fontFamily: fontFamily.semibold },
  caption: { fontSize: 13, fontFamily: fontFamily.medium },
  overline: {
    fontSize: 12,
    fontFamily: fontFamily.semibold,
    letterSpacing: 0.6,
    textTransform: "uppercase" as const,
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const touch = {
  min: 48,
} as const;

/**
 * Myanmar script needs taller line heights so stacked marks are never clipped.
 */
export const lineHeightFor = (lang: "en" | "my", size: number): number =>
  Math.round(size * (lang === "my" ? 1.7 : 1.4));
