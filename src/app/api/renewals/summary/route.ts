// GET /api/renewals/summary?days=90 — the summary card's inputs {counts, valueAtStake, mostUrgent,
// conflictNote, chips[]} plus the sentence the UI shows (a template filled by code, 01 §4.7).
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg, guard } from "@/lib/api-route";
import { getToday } from "@/lib/dates/today";
import { drawerContracts, listEvents, summaryFrom } from "@/lib/renewals/queries";
import { summarySentence } from "@/lib/renewals/summary";

const Query = z.object({ days: z.coerce.number().int().min(1).max(366).default(90) });

async function handleGET(req: Request) {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success)
    return apiError("invalid_input", "Invalid query", z.flattenError(parsed.error).fieldErrors);
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const today = getToday();
  const events = await listEvents(org.orgId);
  const contracts = await drawerContracts(org.orgId, today, events);
  const summary = summaryFrom(events, contracts, today, parsed.data.days);
  return NextResponse.json({
    today,
    contracts: Object.keys(contracts).length,
    ...summary,
    sentence: summarySentence(summary),
  });
}

export const GET = guard(handleGET);
