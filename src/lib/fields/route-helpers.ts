// Shared by the field and conflict route handlers: the acting org and user, and the error mapping.
import { NextResponse } from "next/server";
import { apiError } from "../api-error";
import { requireOrg } from "../api-route";
import { getDb } from "../db/client";
import { getSession } from "../session";
import { userIdForRole, type ActionResult, type Actor } from "./actions";

export async function requireActor(): Promise<{ actor: Actor } | { error: Response }> {
  const org = await requireOrg();
  if ("error" in org) return org;
  const { role } = await getSession();
  return { actor: { orgId: org.orgId, userId: await userIdForRole(getDb(), org.orgId, role) } };
}

/** The action's result as JSON, or its error in the 04 envelope. */
export function actionResponse<T extends object>(r: ActionResult<T>): Response {
  if ("error" in r && typeof r.error === "string" && "message" in r)
    return apiError(r.error, String(r.message));
  return NextResponse.json({ ok: true, ...r });
}
