// "Today" for all business logic (CLAUDE.md): DEMO_TODAY, default 2026-12-20. Never use new Date() for business dates.
export const DEFAULT_DEMO_TODAY = "2026-12-20";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today as an ISO date string (YYYY-MM-DD). */
export function getToday(): string {
  const value = process.env.DEMO_TODAY?.trim();
  if (!value) return DEFAULT_DEMO_TODAY;
  if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new Error(`DEMO_TODAY must be a date like 2026-12-20, got "${value}"`);
  }
  return value;
}
