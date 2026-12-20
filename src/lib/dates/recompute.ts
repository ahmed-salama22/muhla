// Rebuilds a contract's calculated events (contract_events) from its current extracted fields.
// Runs after every change to a value (verify, edit, resolve) and at the end of the seed, so the events
// never drift from the values. Plain code (CLAUDE.md "AI reads; code decides").
//
// T9 scope: the key dates the viewer and Contracts table already use (opt-out, renewal or end, break
// option, guarantee). T10 replaces deriveEvents() with the full engine (decision windows, obligations,
// 05 §8) and keeps recomputeContract() as the entry point.
import { and, eq, isNull } from "drizzle-orm";
import { schema } from "../db/client";
import type { AnyDb } from "../seed/run";
import { formatDate } from "../format";
import { optOutDate } from "../contracts/status";

export interface EventField {
  id: string;
  fieldKey: string;
  lang: string | null;
  valueNum: string | null;
  valueDate: string | null;
  valueBool: boolean | null;
  trust: string;
  trustReason: string | null;
}

export type EventType = (typeof schema.eventType.enumValues)[number];

export interface DerivedEvent {
  type: EventType;
  date: string;
  endDate: string | null;
  label: string;
  basis: string;
  sourceFieldIds: string[];
}

const usable = (r: EventField | undefined) => (r && r.trust !== "not_found" ? r : undefined);

/** The contract's key-date events, from its current fields. Pure. */
export function deriveEvents(rows: EventField[], contractType: string): DerivedEvent[] {
  const pick = (key: string) => {
    const list = rows.filter((r) => r.fieldKey === key && r.trust !== "not_found");
    return list.find((r) => r.lang === "en") ?? list[0];
  };
  const out: DerivedEvent[] = [];
  const end = usable(pick("end_date"));
  const autoRenew = usable(pick("auto_renew"));
  const notices = rows.filter((r) => r.fieldKey === "notice_days" && r.trust !== "not_found");
  const noticeDays = notices.length
    ? Math.max(...notices.map((r) => Number(r.valueNum ?? 0)))
    : null;
  const inConflict = notices.some((r) => r.trust === "conflict");

  const oo = optOutDate({
    autoRenew: autoRenew?.valueBool ?? null,
    noticeDays,
    endDate: end?.valueDate ?? null,
  });
  if (oo && end) {
    const resolved = notices.find((r) => /prevails/.test(r.trustReason ?? ""))?.trustReason;
    const why = inConflict
      ? ` (notice in conflict: the larger value, ${noticeDays} days, is used)`
      : resolved
        ? ` (${resolved.replace(/^Resolved: /, "")})`
        : "";
    out.push({
      type: "optout",
      date: oo,
      endDate: null,
      label: "Opt-out deadline",
      basis: `End ${formatDate(end.valueDate)} − ${noticeDays} days notice${why}`,
      sourceFieldIds: [end.id, ...(autoRenew ? [autoRenew.id] : []), ...notices.map((r) => r.id)],
    });
  }
  if (end?.valueDate) {
    const renews = !!autoRenew?.valueBool;
    out.push({
      type: renews ? "renewal" : "expiry",
      date: end.valueDate,
      endDate: null,
      label: renews ? "Renews" : contractType === "Insurance policy" ? "Policy ends" : "Ends",
      basis: `End date ${formatDate(end.valueDate)}`,
      sourceFieldIds: [end.id, ...(autoRenew ? [autoRenew.id] : [])],
    });
  }
  const bFrom = usable(pick("break_option_from"));
  const bTo = usable(pick("break_option_to"));
  if (bFrom?.valueDate)
    out.push({
      type: "option_opens",
      date: bFrom.valueDate,
      endDate: bTo?.valueDate ?? null,
      label: "Break option opens",
      basis: `Break option from ${formatDate(bFrom.valueDate)}`,
      sourceFieldIds: [bFrom.id],
    });
  if (bTo?.valueDate)
    out.push({
      type: "option_closes",
      date: bTo.valueDate,
      endDate: null,
      label: "Break option closes",
      basis: `Break option until ${formatDate(bTo.valueDate)}`,
      sourceFieldIds: [bTo.id],
    });
  const gExp = usable(pick("guarantee_expiry"));
  if (gExp?.valueDate)
    out.push({
      type: "guarantee_expiry",
      date: gExp.valueDate,
      endDate: null,
      label: "Guarantee expires",
      basis: `Guarantee valid until ${formatDate(gExp.valueDate)}`,
      sourceFieldIds: [gExp.id],
    });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Delete and rebuild the contract's field-based events (obligation events are left alone). */
export async function recomputeContract(
  tx: AnyDb,
  orgId: string,
  contractId: string,
): Promise<DerivedEvent[]> {
  const [contract] = await tx
    .select({ type: schema.contracts.type })
    .from(schema.contracts)
    .where(and(eq(schema.contracts.orgId, orgId), eq(schema.contracts.id, contractId)))
    .limit(1);
  if (!contract) return [];
  const rows = await tx
    .select({
      id: schema.extractedFields.id,
      fieldKey: schema.extractedFields.fieldKey,
      lang: schema.extractedFields.lang,
      valueNum: schema.extractedFields.valueNum,
      valueDate: schema.extractedFields.valueDate,
      valueBool: schema.extractedFields.valueBool,
      trust: schema.extractedFields.trust,
      trustReason: schema.extractedFields.trustReason,
    })
    .from(schema.extractedFields)
    .where(
      and(
        eq(schema.extractedFields.orgId, orgId),
        eq(schema.extractedFields.contractId, contractId),
        eq(schema.extractedFields.isCurrent, true),
      ),
    );
  const events = deriveEvents(rows, contract.type);
  await tx
    .delete(schema.contractEvents)
    .where(
      and(
        eq(schema.contractEvents.orgId, orgId),
        eq(schema.contractEvents.contractId, contractId),
        isNull(schema.contractEvents.obligationId),
      ),
    );
  if (events.length)
    await tx.insert(schema.contractEvents).values(events.map((e) => ({ ...e, orgId, contractId })));
  return events;
}
