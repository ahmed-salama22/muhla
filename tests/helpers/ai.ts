// Test doubles for the LLM gateway: unit tests never call the real API (T6 cost rules).
import { readFileSync } from "node:fs";
import type Anthropic from "@anthropic-ai/sdk";
import type { Send } from "@/lib/ai/gateway";

type Params = Anthropic.MessageCreateParamsNonStreaming;

/** A Messages API response holding one tool call, shaped like a real one. */
export function toolMessage(
  name: string,
  input: unknown,
  usage: { input?: number; output?: number } = {},
  model = "claude-sonnet-5-5",
): Anthropic.Message {
  return {
    id: `msg_test_${Math.random().toString(36).slice(2)}`,
    type: "message",
    role: "assistant",
    model,
    content: [{ type: "tool_use", id: `toolu_${Math.random().toString(36).slice(2)}`, name, input } as Anthropic.ToolUseBlock],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: usage.input ?? 1000, output_tokens: usage.output ?? 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } as Anthropic.Usage,
  } as Anthropic.Message;
}

/** A recorded response from tests/fixtures/ai/<name>.json, with placeholders like {{HAYAT}} filled in. */
export function fixture(name: string, vars: Record<string, string> = {}): Anthropic.Message {
  let raw = readFileSync(`tests/fixtures/ai/${name}.json`, "utf8");
  for (const [k, v] of Object.entries(vars)) raw = raw.replaceAll(`{{${k}}}`, v);
  return (JSON.parse(raw) as { response: Anthropic.Message }).response;
}

/** A fake transport: each call gets the next response from `reply(params, n)`; every request is kept. */
export function fakeSend(reply: (params: Params, n: number) => Anthropic.Message | Error) {
  const calls: Params[] = [];
  const send: Send = async (params) => {
    calls.push(params);
    const r = reply(params, calls.length);
    if (r instanceof Error) throw r;
    return r;
  };
  return { send, calls };
}

/** The name of the (only) tool a request offers. */
export const toolOf = (p: Params): string => (p.tools?.[0] as Anthropic.Tool | undefined)?.name ?? "";
