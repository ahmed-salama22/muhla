// GET /api/contracts?q&type&department&limit — rows for the Contracts table (04-API).
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg, guard } from "@/lib/api-route";
import { listContracts } from "@/lib/contracts/list";
import { getToday } from "@/lib/dates/today";

const Query = z.object({
  q: z.string().max(200).optional(),
  type: z.string().max(100).optional(),
  department: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
});

async function handleGET(req: Request) {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success)
    return apiError("invalid_input", "Invalid query", z.flattenError(parsed.error).fieldErrors);
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const { limit, ...filters } = parsed.data;
  const rows = await listContracts(org.orgId, getToday(), filters);
  return NextResponse.json({ items: rows.slice(0, limit), total: rows.length });
}

export const GET = guard(handleGET);
