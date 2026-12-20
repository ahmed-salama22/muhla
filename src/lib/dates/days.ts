// Plain date arithmetic on ISO dates (YYYY-MM-DD), in UTC so there are no timezone shifts.
// "Today" always comes from getToday() (src/lib/dates/today.ts), never from new Date().

const DAY_MS = 864e5;

function utc(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

/** iso + n days, as an ISO date. */
export function addDays(iso: string, n: number): string {
  return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY_MS);
}
