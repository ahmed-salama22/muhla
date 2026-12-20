// DELETE /api/reminder-rules/:id — removes the rule and its simulated reminders (04-API).
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { requireOrg, routeId } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { deleteRule } from "@/lib/renewals/rules";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  if (!(await deleteRule(getDb(), org.orgId, id.id)))
    return apiError("not_found", "No such reminder rule");
  return NextResponse.json({ ok: true });
}
