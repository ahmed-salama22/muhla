// POST /api/documents/:id/retry — back to `uploaded`, every step's output cleared (04-API); the client then
// calls POST /api/documents/:id/advance until the status is terminal, as after an upload.
import { NextResponse } from "next/server";
import { requireOrg, routeId, guard } from "@/lib/api-route";
import { apiError } from "@/lib/api-error";
import { getDb } from "@/lib/db/client";
import { retryDocument } from "@/lib/ingest/undo";
import type { AnyDb } from "@/lib/seed/run";

type Ctx = { params: Promise<{ id: string }> };

async function handlePOST(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const res = await retryDocument(getDb() as unknown as AnyDb, org.orgId, id.id);
  if (!res) return apiError("not_found", "Document not found");
  return NextResponse.json(res);
}

export const POST = guard(handlePOST);
