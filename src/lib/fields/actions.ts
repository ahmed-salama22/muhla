// The viewer's actions on extracted values (01 §4.5, 04 "Fields, conflicts, audit"): verify, edit,
// resolve a conflict. Each runs in one transaction: change the value, write audit_log, recompute the
// contract's events. Every query filters by org_id.
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { schema } from "../db/client";
import { getField, isFieldKey, type FieldType } from "../fields";
import { formatDate } from "../format";
import type { Role } from "../roles";
import type { AnyDb } from "../seed/run";
import { recomputeContract, type DerivedEvent } from "../dates/recompute";

export type ActionError = { error: "not_found" | "conflict" | "invalid_input"; message: string };
export type ActionResult<T> = T | ActionError;

export interface Actor {
  orgId: string;
  userId: string | null;
}

const F = schema.extractedFields;
const LANG = { ar: "Arabic", en: "English" } as const;

type FieldRowFull = typeof F.$inferSelect;

async function currentField(tx: AnyDb, orgId: string, id: string) {
  const [row] = await tx
    .select()
    .from(F)
    .where(and(eq(F.orgId, orgId), eq(F.id, id), eq(F.isCurrent, true)))
    .limit(1);
  return row;
}

/** The plain value of a row, for audit before/after. */
export function rowValue(
  r: Pick<FieldRowFull, "valueText" | "valueNum" | "valueDate" | "valueBool" | "valueJson">,
) {
  return r.valueDate ?? r.valueNum ?? r.valueBool ?? r.valueText ?? r.valueJson ?? null;
}

function label(key: string): string {
  return (isFieldKey(key) && getField(key).label) || key.replace(/_/g, " ");
}

/** A value shown in an audit note: dates as "31 Dec 2026", the rest as typed. */
function show(key: string, v: unknown): string {
  if (v == null) return "—";
  if (isFieldKey(key) && getField(key).type === "date") return formatDate(String(v));
  if (typeof v === "boolean") return v ? "Yes" : "No";
  return String(v);
}

async function audit(
  tx: AnyDb,
  a: Actor,
  row: {
    action: string;
    entity: string;
    entityId: string;
    contractId: string;
    before: unknown;
    after: unknown;
    note: string;
  },
) {
  await tx.insert(schema.auditLog).values({ orgId: a.orgId, userId: a.userId, ...row });
}

// ---------- verify

export async function verifyField(
  db: AnyDb,
  a: Actor,
  fieldId: string,
): Promise<ActionResult<{ trust: "verified"; events: DerivedEvent[] }>> {
  return db.transaction(async (tx) => {
    const row = await currentField(tx, a.orgId, fieldId);
    if (!row) return { error: "not_found", message: "Value not found" } as const;
    if (row.trust === "conflict")
      return {
        error: "conflict",
        message: "This value is in conflict: choose the language that prevails instead",
      } as const;
    await tx
      .update(F)
      .set({ trust: "verified", verifiedBy: a.userId, verifiedAt: new Date() })
      .where(and(eq(F.orgId, a.orgId), eq(F.id, row.id)));
    await audit(tx, a, {
      action: "field.verify",
      entity: "extracted_field",
      entityId: row.id,
      contractId: row.contractId,
      before: { trust: row.trust, value: rowValue(row) },
      after: { trust: "verified", value: rowValue(row) },
      note: `${label(row.fieldKey)} verified: ${show(row.fieldKey, rowValue(row))}`,
    });
    const events = await recomputeContract(tx, a.orgId, row.contractId);
    return { trust: "verified" as const, events };
  });
}

// ---------- edit

const DATE = z.iso.date();
/** The zod schema for a person's value, by the field's registry type. */
export function valueSchema(type: FieldType) {
  switch (type) {
    case "date":
      return DATE;
    case "num":
      return z.number().finite().nonnegative();
    case "bool":
      return z.boolean();
    case "text":
      return z.string().trim().min(1).max(2000);
    case "json":
      return z.never();
  }
}

const COLUMN = {
  text: "valueText",
  num: "valueNum",
  date: "valueDate",
  bool: "valueBool",
  json: "valueJson",
} as const;

export async function editField(
  db: AnyDb,
  a: Actor,
  fieldId: string,
  value: unknown,
): Promise<ActionResult<{ id: string; events: DerivedEvent[] }>> {
  return db.transaction(async (tx) => {
    const row = await currentField(tx, a.orgId, fieldId);
    if (!row) return { error: "not_found", message: "Value not found" } as const;
    if (!isFieldKey(row.fieldKey))
      return { error: "invalid_input", message: "This value can't be edited" } as const;
    const def = getField(row.fieldKey);
    if (def.type === "json")
      return {
        error: "invalid_input",
        message: `${def.label ?? def.key} can't be edited here`,
      } as const;
    if (row.trust === "conflict")
      return {
        error: "conflict",
        message: "This value is in conflict: choose the language that prevails instead",
      } as const;
    const parsed = valueSchema(def.type).safeParse(value);
    if (!parsed.success)
      return {
        error: "invalid_input",
        message: `Not a valid ${def.type} for ${def.label ?? def.key}`,
      } as const;
    const v = def.type === "num" ? String(parsed.data) : parsed.data;

    await tx
      .update(F)
      .set({ isCurrent: false })
      .where(and(eq(F.orgId, a.orgId), eq(F.id, row.id)));
    const [created] = await tx
      .insert(F)
      .values({
        orgId: a.orgId,
        contractId: row.contractId,
        documentId: row.documentId,
        fieldKey: row.fieldKey,
        lang: row.lang,
        unit: row.unit,
        quote: row.quote,
        clauseId: row.clauseId,
        page: row.page,
        [COLUMN[def.type]]: v,
        trust: "verified",
        trustReason: "Set by a person",
        setBy: "person",
        verifiedBy: a.userId,
        verifiedAt: new Date(),
      })
      .returning({ id: F.id });
    await audit(tx, a, {
      action: "field.edit",
      entity: "extracted_field",
      entityId: created!.id,
      contractId: row.contractId,
      before: { id: row.id, trust: row.trust, value: rowValue(row), set_by: row.setBy },
      after: { id: created!.id, trust: "verified", value: parsed.data, set_by: "person" },
      note: `${def.label ?? def.key} changed: ${show(row.fieldKey, rowValue(row))} → ${show(row.fieldKey, parsed.data)}`,
    });
    const events = await recomputeContract(tx, a.orgId, row.contractId);
    return { id: created!.id, events };
  });
}

// ---------- resolve a conflict

export async function resolveConflict(
  db: AnyDb,
  a: Actor,
  group: string,
  prevails: "ar" | "en",
  note?: string,
): Promise<ActionResult<{ fieldId: string; value: unknown; events: DerivedEvent[] }>> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(F)
      .where(and(eq(F.orgId, a.orgId), eq(F.conflictGroup, group), eq(F.isCurrent, true)));
    if (!rows.length) return { error: "not_found", message: "Conflict not found" } as const;
    const winner = rows.find((r) => r.lang === prevails);
    const losers = rows.filter((r) => r !== winner);
    if (!winner || !losers.length || rows.some((r) => r.trust !== "conflict"))
      return { error: "conflict", message: "This conflict is already resolved" } as const;

    const reason = `Resolved: ${LANG[prevails]} prevails`;
    await tx
      .update(F)
      .set({ trust: "verified", trustReason: reason, verifiedBy: a.userId, verifiedAt: new Date() })
      .where(and(eq(F.orgId, a.orgId), eq(F.id, winner.id)));
    for (const l of losers)
      await tx
        .update(F)
        .set({ isCurrent: false })
        .where(and(eq(F.orgId, a.orgId), eq(F.id, l.id)));

    const lbl = label(winner.fieldKey);
    const val = rowValue(winner);
    const unit = winner.unit === "days" ? " days" : "";
    await audit(tx, a, {
      action: "conflict.resolve",
      entity: "conflict",
      entityId: group,
      contractId: winner.contractId,
      before: Object.fromEntries(
        rows.map((r) => [r.lang ?? r.id, { value: rowValue(r), trust: r.trust }]),
      ),
      after: { prevails, field_id: winner.id, value: val, trust: "verified" },
      note:
        note?.trim() ||
        `${lbl}: ${LANG[prevails]} text set as controlling, ${show(winner.fieldKey, val)}${unit}`,
    });
    const events = await recomputeContract(tx, a.orgId, winner.contractId);
    return { fieldId: winner.id, value: val, events };
  });
}

/** The demo user's id for the session role (audit_log.user_id, verified_by). */
export async function userIdForRole(db: AnyDb, orgId: string, role: Role): Promise<string | null> {
  const [u] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.orgId, orgId), eq(schema.users.role, role)))
    .limit(1);
  return u?.id ?? null;
}
