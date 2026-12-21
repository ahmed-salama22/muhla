// POST /api/brief/:contractId — the renewal brief, streamed as NDJSON events (04-API, 05 §9).
import { requireOrg, routeId, guard } from "@/lib/api-route";
import { briefResponse } from "@/lib/ask/respond";

export const maxDuration = 60;

type Ctx = { params: Promise<{ id: string }> };

async function handlePOST(req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  return briefResponse(req, org.orgId, id.id);
}

export const POST = guard(handlePOST);
