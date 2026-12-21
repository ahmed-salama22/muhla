// Vendors screen (prototype pVendors / vendorDrawer): vendors with contacts, contracts, yearly value, share of
// their category's spend and next date. Plain code over the seeded database; read-only.
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { categoryTotals, loadPortfolio } from "./portfolio";

export interface VendorContact {
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
}

export interface VendorContract {
  id: string;
  title: string;
  type: string;
  value: number | null;
  keyLabel: string | null;
  keyDate: string | null;
  masterDocId: string | null;
}

export interface VendorRow {
  id: string;
  name: string;
  category: string;
  cr: string | null;
  city: string | null;
  critical: boolean;
  contacts: VendorContact[];
  contracts: VendorContract[];
  /** Sum of the vendor's contract values (a one-off contract counts, as in the prototype). */
  value: number;
  /** Percent of the category's yearly spend; null when the vendor has no peers in its category. */
  share: number | null;
  next: { date: string; label: string } | null;
}

export async function loadVendors(orgId: string): Promise<VendorRow[]> {
  const db = getDb();
  const [vendors, contacts, portfolio] = await Promise.all([
    db
      .select()
      .from(schema.vendors)
      .where(eq(schema.vendors.orgId, orgId))
      .orderBy(asc(schema.vendors.createdAt), asc(schema.vendors.id)),
    db
      .select()
      .from(schema.vendorContacts)
      .where(eq(schema.vendorContacts.orgId, orgId))
      .orderBy(asc(schema.vendorContacts.name)),
    loadPortfolio(orgId),
  ]);
  const catTot = categoryTotals(portfolio);
  const catN: Record<string, number> = {};
  for (const v of vendors) catN[v.category] = (catN[v.category] ?? 0) + 1;
  return vendors.map((v) => {
    const cs = portfolio.filter((c) => c.vendorId === v.id);
    const yearly = cs.filter((c) => !c.oneOff).reduce((n, c) => n + (c.value ?? 0), 0);
    const multi = (catN[v.category] ?? 0) > 1;
    const next =
      cs
        .map((c) => c.key)
        .filter((k): k is NonNullable<typeof k> => !!k)
        .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
    return {
      id: v.id,
      name: v.name,
      category: v.category,
      cr: v.crNumber,
      city: v.city,
      critical: v.critical,
      contacts: contacts
        .filter((c) => c.vendorId === v.id)
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary))
        .map((c) => ({ name: c.name, role: c.role, email: c.email, phone: c.phone })),
      contracts: cs.map((c) => ({
        id: c.id,
        title: c.title,
        type: c.type,
        value: c.value,
        keyLabel: c.key?.label ?? null,
        keyDate: c.key?.date ?? null,
        masterDocId: c.masterDocId,
      })),
      value: cs.reduce((n, c) => n + (c.value ?? 0), 0),
      share: multi && catTot[v.category] ? Math.round((yearly / catTot[v.category]!) * 100) : null,
      next,
    };
  });
}
