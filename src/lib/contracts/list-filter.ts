// Contracts table rows: their shape, order and filter. Pure, so the client table can filter as you type.
import type { StatusBadge } from "./status";

export interface ContractDocRow {
  id: string;
  name: string;
  kind: string;
  date: string;
  pages: number | null;
}

export interface ContractRow {
  id: string;
  vendorName: string;
  title: string;
  type: string;
  department: string;
  owner: string;
  contactName: string;
  contactEmail: string;
  value: string;
  oneOff: boolean;
  end: string;
  renewal: string;
  status: StatusBadge;
  /** ISO date the table is sorted by (the next date to act); null sorts last. */
  keyDate: string | null;
  /** Yearly (or total) value in SAR: rows with the same key date put the larger contract first. */
  sortValue: number;
  source: string;
  docs: ContractDocRow[];
}

export interface ContractFilters {
  q?: string;
  type?: string;
  department?: string;
}

/** Sorted by the next date to act, ascending (prototype: keyDate). */
export function sortRows(rows: ContractRow[]): ContractRow[] {
  return [...rows].sort((a, b) =>
    a.keyDate === b.keyDate
      ? b.sortValue - a.sortValue || a.vendorName.localeCompare(b.vendorName)
      : a.keyDate == null
        ? 1
        : b.keyDate == null
          ? -1
          : a.keyDate.localeCompare(b.keyDate),
  );
}

/** The prototype's filter: type, department, and text over vendor, title and type. */
export function filterRows(rows: ContractRow[], f: ContractFilters): ContractRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter(
    (c) =>
      (!f.type || c.type === f.type) &&
      (!f.department || c.department === f.department) &&
      (!q || `${c.vendorName} ${c.title} ${c.type}`.toLowerCase().includes(q)),
  );
}
