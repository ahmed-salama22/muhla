// Server side of the brief: load the inputs, stream the events, write ask_logs (route 'brief').
import { apiError } from "../api-error";
import { getDb, schema } from "../db/client";
import { getToday } from "../dates/today";
import { userIdForRole } from "../fields/actions";
import { clientIp, hitLimit, limitMessage } from "../rate-limit";
import { getSession } from "../session";
import type { AnyDb } from "../seed/run";
import { liveSuggest, runBrief, toView } from "./brief";
import { briefText } from "./brief-text";
import { loadBriefInput } from "./brief-data";
import { ndjsonResponse } from "./ndjson";
import { REPLAY_HEADER, replaySuggest } from "./replay";

export async function briefResponse(
  req: Request,
  orgId: string,
  contractId: string,
  question?: string,
): Promise<Response> {
  const input = await loadBriefInput(orgId, contractId, getToday());
  if (!input) return apiError("not_found", "Contract not found");
  // Recorded Suggested ask for local runs and the default e2e (header); never in production.
  const fixture = process.env.NODE_ENV !== "production" ? req.headers.get(REPLAY_HEADER) : null;
  // The Suggested ask is the only AI call; recorded runs (local/e2e) don't spend, so they don't count.
  if (!fixture) {
    const hit = await hitLimit("ask", clientIp(req));
    if (!hit.ok) return apiError("rate_limited", limitMessage("renewal briefs", hit.retryAfterMin));
  }
  const suggest = fixture ? replaySuggest(fixture) : liveSuggest;
  const { role } = await getSession();
  return ndjsonResponse(async (emit) => {
    const r = await runBrief(input, contractId, orgId, suggest, emit);
    try {
      const db = getDb();
      await db.insert(schema.askLogs).values({
        orgId,
        userId: await userIdForRole(db as unknown as AnyDb, orgId, role),
        contractId,
        route: "brief",
        question: question ?? `Renewal brief for ${input.vendor}`,
        answer: briefText(toView(r.facts), r.ask?.text ?? null),
        citations: r.ask?.citations ?? r.facts.citations,
        droppedCitations: r.ask?.dropped ?? [],
        found: !!r.ask?.found,
      });
    } catch (e) {
      console.error("ask_logs insert failed", e);
    }
  });
}
