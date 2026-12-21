// GET /api/events?year&types=optout,expiry,... — events with contract and vendor info, for the Calendar
// and Timeline (04-API). Events come from the dates engine (contract_events).
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg, guard } from "@/lib/api-route";
import { schema } from "@/lib/db/client";
import { listEvents } from "@/lib/renewals/queries";

const Type = z.enum(schema.eventType.enumValues);
const Query = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  types: z
    .string()
    .max(300)
    .optional()
    .transform((s) =>
      s
        ? s
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        : [],
    )
    .pipe(z.array(Type)),
});

async function handleGET(req: Request) {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success)
    return apiError("invalid_input", "Invalid query", z.flattenError(parsed.error).fieldErrors);
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const items = await listEvents(org.orgId, parsed.data);
  return NextResponse.json({ items, total: items.length });
}

export const GET = guard(handleGET);
