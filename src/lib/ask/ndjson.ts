// The Assistant's stream format (04-API: /api/ask and /api/brief/:id): one JSON event per line.
import type { AskEvent } from "./brief";

export function ndjsonResponse(run: (emit: (e: AskEvent) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AskEvent) => controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
      try {
        await run(emit);
      } catch (e) {
        console.error("ask stream failed", e);
        emit({ type: "error", code: "internal", message: "Something went wrong. Try again." });
        emit({ type: "done", found: false, dropped: [] });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Client side: read the stream and hand each event over as it arrives. */
export async function readAskStream(res: Response, onEvent: (e: AskEvent) => void): Promise<void> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line) onEvent(JSON.parse(line) as AskEvent);
    }
    if (done) break;
  }
}
