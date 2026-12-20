// The demo org's id, looked up from the session's org slug (02: one demo org, no auth in this slice).
// Every query filters by this id (CLAUDE.md: org scoping).
import { eq } from "drizzle-orm";
import { getDb, schema } from "./db/client";
import { getSession } from "./session";

/** The current org's id, or null when the org has not been seeded yet. */
export async function getOrgId(): Promise<string | null> {
  const { org } = await getSession();
  const [row] = await getDb()
    .select({ id: schema.orgs.id })
    .from(schema.orgs)
    .where(eq(schema.orgs.slug, org.slug))
    .limit(1);
  return row?.id ?? null;
}
