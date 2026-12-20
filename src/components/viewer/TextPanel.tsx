"use client";

import { useEffect, useRef } from "react";
import type { DocumentClause } from "@/lib/documents/queries";

// The text Mohla read, for scans and files without fixed pages (01 §4.5): the prototype's .page with one
// .cl per clause, English then its Arabic twin (.cl .ar), the cited clause highlighted (.cl.hl).
export function TextPanel({
  title,
  meta,
  clauses,
  highlight,
}: {
  title: string;
  meta: string;
  clauses: DocumentClause[];
  highlight: string[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const byId = new Map(clauses.map((c) => [c.id, c]));
  // One block per clause: an English clause carries its Arabic twin; a lone Arabic clause stands alone.
  const blocks = clauses.filter(
    (c) => !(c.lang === "ar" && c.pairClauseId && byId.get(c.pairClauseId)?.lang === "en"),
  );
  const on = (c: DocumentClause) =>
    highlight.includes(c.id) || (!!c.pairClauseId && highlight.includes(c.pairClauseId));

  useEffect(() => {
    ref.current?.querySelector(".cl.hl")?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlight]);

  return (
    <div ref={ref} className="page" data-testid="text-panel">
      <h2>{title}</h2>
      <div className="pm">{meta}</div>
      {blocks.map((c) => {
        const twin = c.pairClauseId ? byId.get(c.pairClauseId) : undefined;
        const head = `${c.clauseNo ?? ""}${c.heading ? ` ${c.heading}` : ""}`.trim();
        if (c.lang === "ar")
          return (
            <div
              key={c.id}
              className={`cl ${on(c) ? "hl" : ""}`}
              id={`cl-${c.id}`}
              lang="ar"
              dir="rtl"
            >
              <b>
                البند {c.clauseNo}
                {c.heading ? `: ${c.heading}` : ""}.
              </b>{" "}
              {c.text}
            </div>
          );
        return (
          <div key={c.id} className={`cl ${on(c) ? "hl" : ""}`} id={`cl-${c.id}`}>
            {head ? <b>{head}.</b> : null} {c.text}
            {twin ? (
              <span className="ar" lang="ar" dir="rtl">
                {twin.text}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
