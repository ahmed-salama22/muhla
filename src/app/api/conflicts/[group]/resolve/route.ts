// POST /api/conflicts/:group/resolve {prevails, note?} — winner → verified, loser not current;
// audit conflict.resolve; recompute events (04-API).
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { IdSchema, guard } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { resolveConflict } from "@/lib/fields/actions";
import { actionResponse, requireActor } from "@/lib/fields/route-helpers";

type Ctx = { params: Promise<{ group: string }> };

const Body = z.object({
  prevails: z.enum(["ar", "en"]),
  note: z.string().max(500).optional(),
});

async function handlePOST(req: Request, { params }: Ctx) {
  const { group } = await params;
  if (!IdSchema.safeParse(group).success) return apiError("invalid_input", "group must be a UUID");
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return apiError("invalid_input", "prevails must be 'ar' or 'en'", {
      prevails: parsed.error.issues.map((i) => i.message),
    });
  const a = await requireActor();
  if ("error" in a) return a.error;
  const { prevails, note } = parsed.data;
  return actionResponse(await resolveConflict(getDb(), a.actor, group, prevails, note));
}

export const POST = guard(handlePOST);
