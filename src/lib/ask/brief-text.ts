// The brief as plain text: ask_logs.answer and the Copy button. Pure, safe in client components.
import type { BriefView } from "./brief";

export function briefText(view: BriefView, ask: string | null): string {
  const strip = (s: string) => s.replaceAll("**", "").replace(/ ?\[\[(\d+)\]\]/g, " [$1]");
  return [
    `Renewal brief: ${view.vendor}`,
    view.sub,
    ...view.sections.flatMap((s) => ["", s.heading, ...s.lines.map((l) => `- ${strip(l)}`)]),
    "",
    "Suggested ask",
    ask ? strip(ask) : "—",
  ].join("\n");
}
