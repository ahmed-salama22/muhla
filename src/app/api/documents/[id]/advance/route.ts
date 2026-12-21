// POST /api/documents/:id/advance — runs the next pipeline step and returns
// {status, step, reason?, contractId?, valuesFound?, groupedWith?} (04-API): Read, Classify, Extract, Check.
import { NextResponse } from "next/server";
import { AiUnavailable, BudgetExceeded } from "@/lib/ai/gateway";
import { apiError } from "@/lib/api-error";
import { requireOrg, routeId, guard } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { advance } from "@/lib/ingest/pipeline";
import type { AnyDb } from "@/lib/seed/run";
import { getFile } from "@/lib/storage";

// OCR of a long scan is one Claude call per page inside the Read step.
export const maxDuration = 300;

type Ctx = { params: Promise<{ id: string }> };

async function handlePOST(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  try {
    const res = await advance(getDb() as unknown as AnyDb, org.orgId, id.id, { getFile });
    if (!res) return apiError("not_found", "Document not found");
    return NextResponse.json(res);
  } catch (e) {
    if (e instanceof BudgetExceeded) return apiError("budget_exceeded", e.message);
    if (e instanceof AiUnavailable) return apiError("ai_unavailable", "Mohla's AI can't be reached right now. Try again in a minute.");
    console.error("advance failed:", e instanceof Error ? e.message : e);
    return apiError("internal", "This step failed. Try again.");
  }
}

export const POST = guard(handlePOST);
