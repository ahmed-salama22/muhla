// GET /api/documents?status=pending — the Pending review list (needs_review, failed) (04-API).
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg } from "@/lib/api-route";
import { listPending } from "@/lib/documents/queries";

const Query = z.object({ status: z.literal("pending") });

export async function GET(req: Request) {
  const parsed = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return apiError("invalid_input", "status must be 'pending'");
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const items = await listPending(org.orgId);
  return NextResponse.json({ items, total: items.length });
}
