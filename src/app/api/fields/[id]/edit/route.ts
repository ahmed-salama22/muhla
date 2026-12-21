// POST /api/fields/:id/edit {value} — a new set_by='person' row (typed by the field registry), the old
// row kept as history; audit field.edit; recompute events (04-API).
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { routeId, guard } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { editField } from "@/lib/fields/actions";
import { actionResponse, requireActor } from "@/lib/fields/route-helpers";

type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ value: z.union([z.string(), z.number(), z.boolean()]) });

async function handlePOST(req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return apiError("invalid_input", "value is required", {
      value: parsed.error.issues.map((i) => i.message),
    });
  const a = await requireActor();
  if ("error" in a) return a.error;
  return actionResponse(await editField(getDb(), a.actor, id.id, parsed.data.value));
}

export const POST = guard(handlePOST);
