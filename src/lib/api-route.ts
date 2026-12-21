// Shared bits for route handlers: the org guard and id validation (04: zod on every input).
import { z } from "zod";
import { apiError } from "./api-error";
import { getOrgId } from "./org";

export const IdSchema = z.uuid();

/** The org id, or an error response when the demo org has not been seeded. */
export async function requireOrg(): Promise<{ orgId: string } | { error: Response }> {
  const orgId = await getOrgId();
  if (!orgId) return { error: apiError("not_found", "The demo organization has no data yet.") };
  return { orgId };
}

/** A valid id from the route params, or a 400 response. */
export async function routeId(
  params: Promise<{ id: string }>,
): Promise<{ id: string } | { error: Response }> {
  const { id } = await params;
  const parsed = IdSchema.safeParse(id);
  if (!parsed.success) return { error: apiError("invalid_input", "id must be a UUID") };
  return { id: parsed.data };
}

/** Wrap a route handler so a thrown error becomes the error envelope (500), never an HTML error page. */
export function guard<A extends unknown[]>(
  handler: (...args: A) => Promise<Response>,
): (...args: A) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (e) {
      console.error("route failed:", e instanceof Error ? e.message : e);
      return apiError("internal", "Something went wrong. Try again.");
    }
  };
}
