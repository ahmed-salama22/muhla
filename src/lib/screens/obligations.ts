// Obligations screen (prototype pObligations): every obligation with its vendor, contract, status and source.
// Rows come from the same read as the Renewals drawer; the status is the dates engine's, not stored.
import { eq } from "drizzle-orm";
import { getDb, schema } from "../db/client";
import { obligationStatus, type ObligationStatus } from "../dates/engine";
import { listObligations, type DrawerObligation } from "../renewals/queries";

export interface ObligationRow extends DrawerObligation {
  vendor: string;
  contractTitle: string;
  status: ObligationStatus;
}

export async function loadObligations(orgId: string, today: string): Promise<ObligationRow[]> {
  const [list, contracts] = await Promise.all([
    listObligations(orgId),
    getDb()
      .select({
        id: schema.contracts.id,
        title: schema.contracts.title,
        vendor: schema.vendors.name,
      })
      .from(schema.contracts)
      .leftJoin(schema.vendors, eq(schema.vendors.id, schema.contracts.vendorId))
      .where(eq(schema.contracts.orgId, orgId)),
  ]);
  const byId = new Map(contracts.map((c) => [c.id, c]));
  return list
    .map((o) => ({
      ...o,
      vendor: byId.get(o.contractId)?.vendor ?? "Unknown vendor",
      contractTitle: byId.get(o.contractId)?.title ?? "",
      status: obligationStatus({ dueDate: o.due, doneAt: o.doneAt }, today),
    }))
    .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
}
