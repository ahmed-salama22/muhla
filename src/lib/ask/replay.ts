// A recorded Suggested ask, for development and the default Flow A e2e run (no API call, no llm_calls row).
// The recording stores citations as {{clause:<label>}} because clause ids change on every reseed; they are
// mapped back to this brief's clause ids by label. Never used in production (see the brief route).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as P from "../ai/prompts/brief";
import type { Suggest } from "./brief";

export const REPLAY_HEADER = "x-mohla-ai-fixture";

export function replaySuggest(name: string): Suggest {
  return async (facts) => {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error("bad fixture name");
    let raw = readFileSync(join(process.cwd(), "tests/fixtures/ai", `${name}.json`), "utf8");
    raw = raw.replace(
      /\{\{clause:([^}]+)\}\}/g,
      (_m, label: string) =>
        facts.clauses.find((c) => c.label === label)?.clauseId ?? `unknown:${label}`,
    );
    const msg = JSON.parse(raw) as {
      response: { content: { type: string; name?: string; input?: unknown }[] };
    };
    const tool = msg.response.content.find((b) => b.type === "tool_use" && b.name === P.TOOL_NAME);
    return P.BriefOutput.parse(tool?.input);
  };
}
