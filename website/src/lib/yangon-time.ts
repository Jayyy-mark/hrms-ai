// Yangon (Myanmar, UTC+6:30) wall-clock helpers.
//
// The server runs in UTC. Attendance `date` values are stored as the real UTC
// instant of Yangon midnight for that calendar day, so all records for one
// Yangon day live in the window [midnightUtc, midnightUtc + 1 day).

/**
 * Pseudo-Date whose LOCAL getters (getHours, getMinutes, ...) yield Yangon
 * wall time. Only use local getters on the result — never persist it.
 * (Server TZ is UTC so getTimezoneOffset() = 0; the math stays correct.)
 */
export function yangonNow(): Date {
  const now = new Date();
  return new Date(now.getTime() + (6.5 * 60 + now.getTimezoneOffset()) * 60000);
}

/** The real UTC instant of Yangon midnight "today". */
export function yangonTodayMidnightUtc(): Date {
  const y = yangonNow();
  return new Date(Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - 6.5 * 3600000);
}

/** Real UTC instant of Yangon midnight for the Yangon calendar day containing `instant`. */
export function yangonMidnightUtc(instant: Date): Date {
  const shifted = new Date(instant.getTime() + 6.5 * 3600000);
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 6.5 * 3600000
  );
}

/** "YYYY-MM-DD" of the Yangon calendar day containing `instant`. */
export function yangonDateString(instant: Date): string {
  const shifted = new Date(instant.getTime() + 6.5 * 3600000);
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(shifted.getUTCDate())}`;
}

/** "HH:MM" Yangon wall time for a real instant. */
export function yangonWallHM(instant: Date): string {
  const shifted = new Date(instant.getTime() + 6.5 * 3600000);
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
}

/** Parse "HH:MM" (or "H:MM") into minutes since midnight. Returns null when invalid. */
export function parseHHMM(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Resolve a user-supplied day ("2025-06-01", or a full ISO timestamp) to the
 * real UTC instant of Yangon midnight for that day. Returns null when invalid.
 */
export function yangonMidnightFromInput(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(Date.UTC(y, mo - 1, d) - 6.5 * 3600000);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
