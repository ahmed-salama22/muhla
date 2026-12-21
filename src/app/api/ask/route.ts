// POST /api/ask {question, contractId?} — routes the question (05 §9). "Renewal brief for <vendor>" streams the
// brief; contract and portfolio questions are Simulated in this slice and answer so.
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg, guard } from "@/lib/api-route";
import { briefResponse } from "@/lib/ask/respond";
import { ndjsonResponse } from "@/lib/ask/ndjson";
import { routeQuestion, SIMULATED_ANSWER } from "@/lib/ask/route";
import { getDb, schema } from "@/lib/db/client";

export const maxDuration = 60;

const Body = z.object({
  question: z.string().trim().min(1).max(500),
  contractId: z.uuid().nullish(),
});

async function handlePOST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return apiError(
      "invalid_input",
      "question is required",
      z.flattenError(parsed.error).fieldErrors as Record<string, string[]>,
    );
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const { question, contractId = null } = parsed.data;

  const C = schema.contracts;
  const contracts = await getDb()
    .select({ id: C.id, vendor: schema.vendors.name })
    .from(C)
    .innerJoin(schema.vendors, eq(schema.vendors.id, C.vendorId))
    .where(and(eq(C.orgId, org.orgId)))
    .orderBy(asc(C.createdAt), asc(C.id));
  if (contractId && !contracts.some((c) => c.id === contractId))
    return apiError("not_found", "Contract not found");

  const r = routeQuestion(question, contractId ?? null, contracts);
  if (r.route === "brief") return briefResponse(req, org.orgId, r.contractId, question);
  return ndjsonResponse(async (emit) => {
    emit({
      type: "route",
      route: r.route,
      contractId: r.route === "contract" ? r.contractId : null,
      vendor: null,
    });
    emit({ type: "delta", text: SIMULATED_ANSWER });
    emit({ type: "citations", citations: [] });
    emit({ type: "done", found: false, dropped: [], simulated: true });
  });
}

export const POST = guard(handlePOST);
