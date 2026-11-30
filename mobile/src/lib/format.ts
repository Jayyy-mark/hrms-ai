// Yangon (UTC+6:30) date, time, currency, and business-day helpers

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Converts a server ISO date/instant into "YYYY-MM-DD" in Yangon time (UTC+6:30).
 * Works accurately for both Yangon-midnight instants (attendance.date, holiday.date)
 * and UTC-midnight instants (leaveRequest.startDate/endDate).
 */
export function toYangonDateKey(input: string | Date | null | undefined): string {
  if (!input) return "";
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "";
  const shifted = new Date(d.getTime() + 6.5 * 3600000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/**
 * Formats an instant to Yangon wall-clock "HH:MM" (e.g., "08:54" or "17:35").
 */
export function formatYangonHM(input: string | Date | null | undefined): string {
  if (!input) return "--:--";
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return "--:--";
  const shifted = new Date(d.getTime() + 6.5 * 3600000);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const MONTHS_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatDateDisplay(input: string | Date | null | undefined): string {
  const key = toYangonDateKey(input);
  if (!key) return "-";
  const [y, m, d] = key.split("-").map(Number);
  return `${pad2(d)} ${MONTHS_SHORT[m - 1] ?? ""} ${y}`;
}

export function formatDateTimeDisplay(input: string | Date | null | undefined): string {
  if (!input) return "-";
  return `${formatDateDisplay(input)} · ${formatYangonHM(input)}`;
}

export function formatMonthYear(year: number, monthIndex0: number): string {
  return `${MONTHS_FULL[monthIndex0] ?? ""} ${year}`;
}

export function formatMMK(kyat: number | null | undefined): string {
  if (kyat == null) return "-";
  return `${kyat.toLocaleString("en-US")} Ks`;
}

export function getInitials(name?: string | null): string {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "U";
}

/**
 * Inclusive Mon-Fri business day counter matching website/src/app/api/leave/requests/route.ts
 */
export function countBusinessDays(startYmd: string, endYmd: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(endYmd)) {
    return 0;
  }
  const start = new Date(`${startYmd}T00:00:00.000Z`);
  const end = new Date(`${endYmd}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }
  let cursor = start.getTime();
  const last = end.getTime();
  let count = 0;
  while (cursor <= last && count < 366) {
    const dow = new Date(cursor).getUTCDay();
    if (dow !== 0 && dow !== 6) count += 1;
    cursor += 86400000;
  }
  return count;
}

/**
 * Enumerates all "YYYY-MM-DD" dates between startYmd and endYmd inclusive.
 */
export function expandDateRange(startInput: string, endInput: string): string[] {
  const sKey = toYangonDateKey(startInput);
  const eKey = toYangonDateKey(endInput);
  if (!sKey || !eKey) return [];
  const start = new Date(`${sKey}T00:00:00.000Z`);
  const end = new Date(`${eKey}T00:00:00.000Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return [];

  const out: string[] = [];
  let cursor = start.getTime();
  const last = end.getTime();
  while (cursor <= last && out.length < 120) {
    const d = new Date(cursor);
    out.push(`${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`);
    cursor += 86400000;
  }
  return out;
}
