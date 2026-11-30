// GTL HR App Theme Palette & Design Tokens
// Royal Navy (#212A6E) + Sky Azure (#2490E6) + Calm Light Neutral Canvas

export const palette = {
  navy900: "#141A4A",
  navy700: "#212A6E",
  navy500: "#2C388A",
  navy300: "#4452B0",
  navy100: "#E7EAF6",

  azure500: "#2490E6", // fills, icons, accents
  azure700: "#1C6BB8", // text links on white (passes WCAG AA)
  azure300: "#54AEF4",
  azure50: "#EAF4FD",

  neutral0: "#FFFFFF",
  neutral50: "#F5F7FB", // screen background
  neutral100: "#EEF1F7",
  neutral200: "#E2E8F0", // borders
  neutral400: "#94A3B8",
  neutral500: "#64748B",
  neutral700: "#334155",
  neutral900: "#0F172A", // primary text

  green700: "#047857",
  green50: "#D1FAE5",
  green200: "#A7F3D0",

  amber700: "#B45309",
  amber50: "#FEF3C7",

  red700: "#B91C1C",
  red50: "#FEE2E2",

  slate700: "#475569",
  slate50: "#E2E8F0",

  white60: "rgba(255, 255, 255, 0.60)",
  white18: "rgba(255, 255, 255, 0.18)",
  white12: "rgba(255, 255, 255, 0.12)",
  white08: "rgba(255, 255, 255, 0.08)",
  backdrop: "rgba(20, 26, 74, 0.56)",
} as const;

export const colors = {
  primary: palette.navy700,
  primaryDark: palette.navy900,
  primarySoft: palette.navy100,
  accent: palette.azure500,
  accentSoft: palette.azure50,
  link: palette.azure700,
  background: palette.neutral50,
  surface: palette.neutral0,
  surfaceAlt: palette.neutral100,
  border: palette.neutral200,
  divider: palette.neutral100,
  textPrimary: palette.neutral900,
  textSecondary: palette.neutral500,
  textMuted: palette.neutral400,
  textOnPrimary: palette.neutral0,
  textOnPrimaryMuted: palette.white60,
  success: palette.green700,
  successBg: palette.green50,
  warning: palette.amber700,
  warningBg: palette.amber50,
  danger: palette.red700,
  dangerBg: palette.red50,
  info: palette.azure700,
  infoBg: palette.azure50,
} as const;

export type StatusKey =
  | "DRAFT"
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "CANCELLED"
  | "RETURNED"
  | "PRESENT"
  | "LATE"
  | "HALF_DAY"
  | "ON_LEAVE"
  | "HOLIDAY"
  | "ABSENT";

export const statusStyles: Record<
  StatusKey,
  { fg: string; bg: string; icon: string; label: string; shortCode: string }
> = {
  DRAFT: {
    fg: palette.slate700,
    bg: palette.slate50,
    icon: "document-outline",
    label: "Draft",
    shortCode: "D",
  },
  PENDING: {
    fg: palette.amber700,
    bg: palette.amber50,
    icon: "time-outline",
    label: "Pending",
    shortCode: "P",
  },
  APPROVED: {
    fg: palette.green700,
    bg: palette.green50,
    icon: "checkmark-circle-outline",
    label: "Approved",
    shortCode: "A",
  },
  REJECTED: {
    fg: palette.red700,
    bg: palette.red50,
    icon: "close-circle-outline",
    label: "Rejected",
    shortCode: "R",
  },
  CANCELLED: {
    fg: palette.slate700,
    bg: palette.slate50,
    icon: "ban-outline",
    label: "Cancelled",
    shortCode: "X",
  },
  RETURNED: {
    fg: palette.azure700,
    bg: palette.azure50,
    icon: "return-down-back-outline",
    label: "Returned",
    shortCode: "R",
  },
  PRESENT: {
    fg: palette.green700,
    bg: palette.green50,
    icon: "checkmark-circle-outline",
    label: "Present",
    shortCode: "P",
  },
  LATE: {
    fg: palette.amber700,
    bg: palette.amber50,
    icon: "alarm-outline",
    label: "Late",
    shortCode: "L",
  },
  HALF_DAY: {
    fg: palette.azure700,
    bg: palette.azure50,
    icon: "contrast-outline",
    label: "Half Day",
    shortCode: "H",
  },
  ON_LEAVE: {
    fg: palette.navy700,
    bg: palette.navy100,
    icon: "calendar-outline",
    label: "Leave",
    shortCode: "V",
  },
  HOLIDAY: {
    fg: palette.slate700,
    bg: palette.slate50,
    icon: "sparkles-outline",
    label: "Holiday",
    shortCode: "★",
  },
  ABSENT: {
    fg: palette.red700,
    bg: palette.red50,
    icon: "close-circle-outline",
    label: "Absent",
    shortCode: "A",
  },
} as const;

export const shadow = {
  card: {
    shadowColor: palette.navy900,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  floating: {
    shadowColor: palette.navy900,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
} as const;

// Backward-compatible legacy exports mapped cleanly to the new palette
export const COLORS = {
  navyDarkest: palette.navy900,
  navyDark: "#182058",
  navyPrimary: palette.navy700,
  navyMedium: palette.navy500,
  navyLight: palette.navy300,
  navySoft: palette.navy100,
  navyBorder: "#34408E",

  azurePrimary: palette.azure500,
  azureDark: palette.azure700,
  azureLight: palette.azure300,
  azureSoft: palette.azure50,

  tealDarkest: palette.navy900,
  tealDark: "#182058",
  tealPrimary: palette.navy700,
  tealMedium: palette.navy500,
  tealLight: palette.navy300,
  tealSoft: palette.navy100,
  tealBorder: "#34408E",

  orangePrimary: palette.azure500,
  orangeDark: palette.azure700,
  orangeLight: palette.azure300,
  orangeSoft: palette.azure50,

  aquaPrimary: palette.azure500,
  aquaDark: palette.azure700,
  aquaSoft: palette.azure50,

  background: palette.neutral50,
  card: palette.neutral0,
  cardAlt: palette.neutral100,
  textPrimary: palette.neutral900,
  textSecondary: palette.neutral500,
  textMuted: palette.neutral400,
  textOnDark: palette.neutral0,
  textOnDarkMuted: palette.white60,
  border: palette.neutral200,
  divider: palette.neutral100,

  present: palette.green700,
  presentSoft: palette.green50,
  late: palette.amber700,
  lateSoft: palette.amber50,
  halfDay: palette.azure700,
  halfDaySoft: palette.azure50,
  onLeave: palette.navy700,
  onLeaveSoft: palette.navy100,
  holiday: palette.slate700,
  holidaySoft: palette.slate50,
  absent: palette.red700,
  absentSoft: palette.red50,

  success: palette.green700,
  successSoft: palette.green50,
  warning: palette.amber700,
  warningSoft: palette.amber50,
  danger: palette.red700,
  dangerSoft: palette.red50,
  info: palette.azure700,
  infoSoft: palette.azure50,
} as const;

export const SHADOWS = shadow;
