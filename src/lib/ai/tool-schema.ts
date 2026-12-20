// zod schema → JSON schema for a tool's input_schema (05 §0: the same schema as zod and as the tool).
// Strict tool use accepts a subset of JSON Schema, so numeric/length/format limits are dropped here;
// zod still enforces them on the way back.
import { z, type ZodType } from "zod";

const DROP = new Set(["$schema", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength", "pattern", "format", "minItems", "maxItems"]);

function clean(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(clean);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node)) {
    if (DROP.has(k)) continue;
    out[k] = k === "properties" ? Object.fromEntries(Object.entries(v as object).map(([p, s]) => [p, clean(s)])) : clean(v);
  }
  if (out.type === "object") out.additionalProperties = false;
  return out;
}

export function toToolSchema(schema: ZodType): { type: "object"; [k: string]: unknown } {
  const json = clean(z.toJSONSchema(schema, { io: "input" })) as { type: "object"; [k: string]: unknown };
  if (json.type !== "object") throw new Error("A tool schema must be an object");
  return json;
}
