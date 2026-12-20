// Classify (05 §2): Haiku says what the document is and where it belongs; code decides what to do with it:
// reject non-contracts, match or create the vendor, join an existing contract family or start a new one.
import { and, eq, or } from "drizzle-orm";
import { callStructured } from "@/lib/ai/gateway";
import * as prompt from "@/lib/ai/prompts/classify";
import { schema } from "@/lib/db/client";
import type { AnyDb } from "@/lib/seed/run";
import { normalizeVendorName } from "@/lib/vendors/normalize";

/** Join an existing contract only at this confidence or above (05 §2). */
export const JOIN_CONFIDENCE = 0.7;

export async function contractRefs(db: AnyDb, orgId: string): Promise<prompt.ContractRef[]> {
  const C = schema.contracts;
  return db
    .select({ id: C.id, vendor: schema.vendors.name, title: C.title, type: C.type })
    .from(C)
    .leftJoin(schema.vendors, eq(schema.vendors.id, C.vendorId))
    .where(eq(C.orgId, orgId))
    .orderBy(C.createdAt);
}

export async function classifyText(orgId: string, text: string, contracts: prompt.ContractRef[]): Promise<prompt.ClassifyOutput> {
  return callStructured("classify", {
    orgId,
    promptVersion: prompt.PROMPT_VERSION,
    system: prompt.SYSTEM,
    messages: [{ role: "user", content: prompt.userMessage(text, contracts) }],
    schema: prompt.ClassifyOutput,
    toolName: prompt.TOOL_NAME,
    toolDescription: "Record what this document is and which contract it belongs to.",
    maxTokens: prompt.MAX_TOKENS,
  });
}

export type Placement =
  | { kind: "reject" }
  | { kind: "join"; contractId: string }
  | { kind: "new" };

/** What code does with the model's answer. Only ids that were offered can be joined. */
export function placement(out: prompt.ClassifyOutput, offered: prompt.ContractRef[]): Placement {
  if (out.kind === "not_a_contract") return { kind: "reject" };
  const id = out.belongsToContractId;
  if (id && out.confidence >= JOIN_CONFIDENCE && offered.some((c) => c.id === id)) return { kind: "join", contractId: id };
  return { kind: "new" };
}

/** The vendor with the same normalized name or CR number, else a new one. */
export async function matchOrCreateVendor(db: AnyDb, orgId: string, v: prompt.ClassifyOutput["vendor"]): Promise<{ id: string; created: boolean }> {
  const V = schema.vendors;
  const nameNorm = normalizeVendorName(v.name);
  const cr = v.crNumber?.replace(/\D/g, "") || null;
  const [found] = await db
    .select({ id: V.id })
    .from(V)
    .where(and(eq(V.orgId, orgId), cr ? or(eq(V.nameNorm, nameNorm), eq(V.crNumber, cr)) : eq(V.nameNorm, nameNorm)))
    .limit(1);
  if (found) return { id: found.id, created: false };
  const [row] = await db
    .insert(V)
    .values({ orgId, name: v.name, nameAr: v.nameAr, nameNorm, crNumber: cr, city: v.city })
    .returning({ id: V.id });
  return { id: row!.id, created: true };
}
