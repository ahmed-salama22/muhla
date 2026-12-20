// Shared display formats, identical on server and client (08-DESIGN): money like the prototype's money(),
// dates like its fd(). Inputs may be numbers or the strings postgres.js returns for numeric/date columns.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const EMPTY = "—";

/** SAR amounts: `SAR 2.4M`, `SAR 22.04M`, `SAR 900K`. Missing or zero shows "—", as in the prototype. */
export function formatMoney(value: number | string | null | undefined): string {
  if (value == null || value === "") return EMPTY;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n === 0) return EMPTY;
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs >= 1e6) return `${sign}SAR ${(abs / 1e6).toFixed(2).replace(/\.?0+$/, "")}M`;
  return `${sign}SAR ${Math.round(abs / 1e3)}K`;
}

/** ISO date (YYYY-MM-DD, or a Date) as `31 Dec 2026`. Missing shows "—". */
export function formatDate(value: string | Date | null | undefined): string {
  if (value == null || value === "") return EMPTY;
  const iso = value instanceof Date ? value.toISOString().slice(0, 10) : value.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return EMPTY;
  const [, y, mo, d] = m;
  const month = MONTHS[Number(mo) - 1];
  if (!month) return EMPTY;
  return `${Number(d)} ${month} ${y}`;
}
