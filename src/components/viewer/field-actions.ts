// Client side of the viewer's actions: calls the 04 endpoints and words the toast.
import { formatDate } from "@/lib/format";
import type { ViewerGroup } from "@/lib/contracts/viewer-fields";
import type { FieldAction } from "./ExtractedPane";

type Ev = { type: string; date: string };
const LANG = { ar: "Arabic", en: "English" } as const;

async function post(
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const res = await fetch(url, {
    method: "POST",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => null);
  const data = ((await res?.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  return { ok: !!res?.ok, data };
}

function errorText(data: Record<string, unknown>): string {
  const e = data.error as { message?: string } | undefined;
  return e?.message ?? "Could not save. Try again.";
}

/** The opt-out deadline the viewer shows now, as an ISO-free label ("31 Dec 2026"), if any. */
export function shownOptOut(groups: ViewerGroup[]): string | null {
  const f = groups.flatMap((g) => g.fields).find((x) => x.key === "opt_out");
  return f && f.value !== "—" ? f.value : null;
}

/** Run one action. Returns the toast text and whether it worked. */
export async function runFieldAction(
  a: FieldAction,
  groups: ViewerGroup[],
): Promise<{ ok: boolean; toast: string }> {
  if (a.kind === "verify") {
    const ids = a.field.rows.filter((r) => r.trust === "needs_review").map((r) => r.id);
    for (const id of ids) {
      const r = await post(`/api/fields/${id}/verify`);
      if (!r.ok) return { ok: false, toast: errorText(r.data) };
    }
    return { ok: true, toast: "Value verified" };
  }
  if (a.kind === "edit") {
    for (const { row, value } of a.values) {
      // An unchanged value was confirmed by the person: verify it rather than copy it.
      if (value === row.input) {
        const v = await post(`/api/fields/${row.id}/verify`);
        if (!v.ok) return { ok: false, toast: errorText(v.data) };
        continue;
      }
      const typed =
        row.type === "num" ? Number(value) : row.type === "bool" ? value === "true" : value;
      const r = await post(`/api/fields/${row.id}/edit`, { value: typed });
      if (!r.ok) return { ok: false, toast: errorText(r.data) };
    }
    return { ok: true, toast: "Value saved and marked verified" };
  }
  const before = shownOptOut(groups);
  const r = await post(`/api/conflicts/${a.field.conflictGroup}/resolve`, { prevails: a.prevails });
  if (!r.ok) return { ok: false, toast: errorText(r.data) };
  const unit = a.field.key === "notice_days" ? " days" : "";
  let toast = `${LANG[a.prevails]} text set as controlling: ${String(r.data.value)}${unit}`;
  const oo = (r.data.events as Ev[] | undefined)?.find((e) => e.type === "optout");
  if (oo) {
    const after = formatDate(oo.date);
    toast +=
      after === before ? `. Deadline confirmed for ${after}` : `. Deadline moved to ${after}`;
  }
  return { ok: true, toast };
}
