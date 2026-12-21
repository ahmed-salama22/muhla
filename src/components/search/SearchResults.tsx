import Link from "next/link";
import type { ReactNode } from "react";
import type { CompareResult, SearchResult } from "@/lib/screens/search";
import { COLUMN_LABEL } from "@/lib/screens/search";
import { UnderstoodButtons } from "./SearchActions";

// Results of a Simulated Quick Search (prototype pSearch / cmpBody). Server components: no state, only links.
function SimulatedNote({ example }: { example: string }) {
  return (
    <div className="alert a-gray" data-testid="simulated-note">
      <i className="fa-solid fa-flask" />
      <span>
        <b>Simulated</b> — this slice does not run a live search. Showing the result set for the
        closest example query, “{example}”.
      </span>
    </div>
  );
}

function highlight(text: string, hits: string[]): ReactNode {
  const words = [...new Set(hits)].filter((w) => w.length > 2);
  if (!words.length) return text;
  const re = new RegExp(
    `(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`,
    "ig",
  );
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

export function SearchResults({ q, r }: { q: string; r: SearchResult }) {
  if (!r.items.length)
    return (
      <div className="alert a-gray">
        <i className="fa-solid fa-circle-info" />
        <span>
          Nothing in your contracts matches “{q}”. Searched {r.contractCount} contracts and{" "}
          {r.documentCount} documents. Try other words.
        </span>
      </div>
    );
  return (
    <>
      <SimulatedNote example={r.example} />
      <div className="understood">
        Understood as{" "}
        {(r.concepts.length ? r.concepts : ["Exact words only"]).map((l) => (
          <span className="tchip" key={l}>
            {l}
          </span>
        ))}
        <span className="tchip">
          <i className="fa-regular fa-folder-open muted" />
          {r.contractCount} contracts searched
        </span>
        <span style={{ flex: 1 }} />
        <UnderstoodButtons q={q} mode="search" />
      </div>
      <p className="muted sm" style={{ marginBottom: 10 }}>
        {r.total} passages in {r.contractsHit} contracts
        {r.total > r.items.length ? `, showing the ${r.items.length} strongest` : ""}
      </p>
      {r.items.map((i) => (
        <Link
          key={i.clauseId}
          className="res"
          href={`/documents/${i.documentId}?clause=${i.clauseId}`}
        >
          <div className="rt">
            <b>{i.vendor}</b>
            <span className="muted sm">{i.contractTitle}</span>
            <span className="badge b-gray">
              Clause {i.clauseNo ?? "—"} · {i.heading ?? "Untitled"}
            </span>
            {i.meaning ? (
              <span
                className="badge b-pri"
                title="Matched by meaning: this clause covers what you asked about, in other words."
              >
                Meaning match
              </span>
            ) : null}
            <span style={{ flex: 1 }} />
            <span className="lnk sm">{i.docName}</span>
          </div>
          <div className="rq">
            {i.lang === "ar" ? (
              <span lang="ar" dir="rtl">
                {i.text}
              </span>
            ) : (
              highlight(i.text, i.hits)
            )}
            {i.ar ? (
              <span className="rar" lang="ar" dir="rtl">
                {i.ar}
              </span>
            ) : null}
          </div>
        </Link>
      ))}
    </>
  );
}

export function CompareResults({ q, r }: { q: string; r: CompareResult }) {
  if (!r.rows.length)
    return (
      <div className="alert a-gray">
        <i className="fa-solid fa-circle-info" />
        <span>
          No contracts contain the terms in this question. Searched {r.contractCount} contracts and{" "}
          {r.documentCount} documents. Try other words.
        </span>
      </div>
    );
  return (
    <>
      <SimulatedNote example={r.example} />
      <div className="understood">
        Understood as{" "}
        <span className="tchip">
          <i className="fa-regular fa-folder-open muted" />
          {r.rows.length} contracts
        </span>
        {r.columns.map((k) => (
          <span className="tchip" key={k}>
            {COLUMN_LABEL[k]}
          </span>
        ))}
        <span className="tchip">
          <i className="fa-solid fa-book muted" />
          Checked against the playbook
        </span>
        <span style={{ flex: 1 }} />
        <UnderstoodButtons q={q} mode="compare" />
      </div>
      <div className={`alert ${r.flags ? "a-warn" : "a-info"}`}>
        <i className={`fa-solid ${r.flags ? "fa-triangle-exclamation" : "fa-circle-check"}`} />
        <span>
          {r.flags
            ? `${r.flags} values break the playbook or could not be found. They are highlighted below.`
            : "All values meet the playbook."}
        </span>
      </div>
      <div className="twrap">
        <table>
          <thead>
            <tr>
              <th>Vendor and contract</th>
              <th className="num">Yearly value</th>
              {r.columns.map((k) => (
                <th key={k}>{COLUMN_LABEL[k]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.rows.map((row) => (
              <tr key={row.contractId}>
                <td className="t1">
                  {row.vendor}
                  <span className="s2">{row.title}</span>
                </td>
                <td className="num">{row.value}</td>
                {row.cells.map((c, i) => (
                  <td key={i} className={`cmp ${c.bad ? "bad" : ""}`}>
                    {c.text}
                    {c.note ? <span className="muted sm"> {c.note}</span> : null}{" "}
                    {c.ref ? (
                      <Link className="cite" href={c.ref.href} title={c.ref.title}>
                        {i + 1}
                      </Link>
                    ) : null}
                    {c.bad ? (
                      <span className="flag">
                        <i className="fa-solid fa-triangle-exclamation" /> {c.bad}
                      </span>
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
