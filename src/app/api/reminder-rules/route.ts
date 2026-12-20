// GET /api/reminder-rules — the rules; POST {days_before, event_kind, scope, notify, channel} — creates a
// rule and plans its simulated reminders (04-API). Sending is Simulated: nothing leaves the app.
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { requireOrg } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { listRules } from "@/lib/renewals/queries";
import { createRule, RuleInput } from "@/lib/renewals/rules";

export async function GET() {
  const org = await requireOrg();
  if ("error" in org) return org.error;
  return NextResponse.json({ items: await listRules(org.orgId) });
}

export async function POST(req: Request) {
  const parsed = RuleInput.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return apiError("invalid_input", "Invalid rule", z.flattenError(parsed.error).fieldErrors);
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const { rule, planned } = await createRule(getDb(), org.orgId, parsed.data);
  return NextResponse.json({ ok: true, rule, planned }, { status: 201 });
}
