// POST /api/fields/:id/verify — trust → verified; audit field.verify; recompute events (04-API).
import { routeId } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { verifyField } from "@/lib/fields/actions";
import { actionResponse, requireActor } from "@/lib/fields/route-helpers";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const a = await requireActor();
  if ("error" in a) return a.error;
  return actionResponse(await verifyField(getDb(), a.actor, id.id));
}
