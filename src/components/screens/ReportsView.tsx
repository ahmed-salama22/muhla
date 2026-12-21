"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useShell } from "@/components/shell/ShellContext";
import { SIMULATED } from "@/lib/simulated";
import type { Dashboard, ReportsData } from "@/lib/screens/reports";

// AI reports (01 §4.10, Simulated; prototype pReports, dash, bars). The saved reports are computed on the server
// from the database. Generate is scripted: the example question shows r1, any other says "Simulated in this slice".
export const EXAMPLE_QUESTION = "committed spend by department for 2027";

function Bars({ rows }: { rows: { label: string; value: number; text: string }[] }) {
  const max = Math.max(...rows.map((d) => d.value), 1);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {rows.map((d) => (
        <div
          key={d.label}
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(80px,140px) minmax(60px,1fr) auto",
            gap: 12,
            alignItems: "center",
            fontSize: 13,
          }}
        >
          <span
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
            title={d.label}
          >
            {d.label}
          </span>
          <div style={{ height: 14, background: "var(--bg-subtle)", borderRadius: 4 }}>
            <div
              style={{
                height: 14,
                borderRadius: 4,
                background: "#456EB2",
                width: `${(d.value / max) * 100}%`,
              }}
            />
          </div>
          <span className="num" style={{ textAlign: "right", fontWeight: 600 }}>
            {d.text}
          </span>
        </div>
      ))}
    </div>
  );
}

function Dash({ d }: { d: Dashboard }) {
  return (
    <>
      {d.kpis.length ? (
        <div className="kpis k3">
          {d.kpis.map((k) => (
            <div className="kpi bd" key={k.label}>
              <div className="l">{k.label}</div>
              <div className="v" style={k.small ? { fontSize: 18 } : undefined}>
                {k.value}
              </div>
              {k.hint ? <div className="h">{k.hint}</div> : null}
            </div>
          ))}
        </div>
      ) : null}
      {d.panels.length ? (
        <div className="dgrid">
          {d.panels.map((p) => (
            <div className="panel" key={p.title}>
              <h4>{p.title}</h4>
              {p.bars ? <Bars rows={p.bars} /> : null}
              {p.lines?.map((l) => (
                <p key={l} style={{ marginBottom: 8 }}>
                  {l}
                </p>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      {d.table ? (
        <div className="twrap">
          <table>
            <thead>
              <tr>
                {d.table.head.map((h) => (
                  <th key={h.label} className={h.num ? "num" : undefined}>
                    {h.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.table.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((c, j) => (
                    <td
                      key={j}
                      className={[
                        c.num ? "num" : "",
                        c.strong ? "t1" : "",
                        c.nowrap ? "nowrap" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {c.dot ? (
                        <span className="dot" style={{ background: c.dot, marginRight: 6 }} />
                      ) : null}
                      {c.href ? <Link href={c.href}>{c.text}</Link> : c.text}
                      {c.cite ? (
                        <Link className="cite" href={c.cite.href} title={c.cite.title}>
                          {c.cite.n}
                        </Link>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

export function ReportsView({ data }: { data: ReportsData }) {
  const { toast } = useShell();
  const [cur, setCur] = useState(data.reports[0]?.id ?? "");
  const [custom, setCustom] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastRun, setLastRun] = useState<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const report = data.reports.find((r) => r.id === cur) ?? data.reports[0];
  if (!report) return null;

  const load = (then: () => void) => {
    setLoading(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setLoading(false);
      then();
    }, 900);
  };
  const open = (id: string) => {
    setCustom(null);
    setCur(id);
  };
  const run = (id: string) => {
    setCustom(null);
    setCur(id);
    load(() => setLastRun((p) => ({ ...p, [id]: "Just now" })));
  };
  const generate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const text = new FormData(e.currentTarget).get("q")?.toString().trim() ?? "";
    if (!text) return;
    const t = text.toLowerCase();
    const saved = data.reports.find((r) => r.question.toLowerCase() === t);
    const r1 = data.reports[0];
    const target = saved ?? (t.includes(EXAMPLE_QUESTION) ? r1 : undefined);
    if (target) {
      setCustom(null);
      setCur(target.id);
      load(() => setLastRun((p) => ({ ...p, [target.id]: "Just now" })));
    } else {
      setCustom(text);
      load(() => {});
    }
  };
  const when = (id: string, base: string) => lastRun[id] ?? base;

  return (
    <>
      <PageHeader
        title="AI reports"
        sub="Ask a question, get a dashboard, export it to PowerPoint"
      />
      <div className="rlay">
        <div className="card" style={{ padding: 12, alignSelf: "start" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "4px 6px 10px",
            }}
          >
            <b>Saved reports</b>
            <button className="lnk sm" onClick={() => input.current?.focus()}>
              + New
            </button>
          </div>
          <div className="sq">
            {data.reports.map((r) => (
              <div key={r.id} className={`sqi ${!custom && r.id === cur ? "on" : ""}`}>
                <button
                  className="q"
                  style={{ textAlign: "left" }}
                  data-testid={`report-${r.id}`}
                  onClick={() => open(r.id)}
                >
                  {r.question}
                  <small>Last run {when(r.id, r.lastRun)}</small>
                </button>
                <button
                  className="ibtn"
                  title="Run again"
                  aria-label="Run again"
                  onClick={() => run(r.id)}
                >
                  <i className="fa-solid fa-rotate-right" />
                </button>
              </div>
            ))}
          </div>
        </div>
        <div>
          <div className="card">
            <form className="askhero" onSubmit={generate}>
              <i className="fa-solid fa-wand-magic-sparkles lead" />
              <input
                ref={input}
                name="q"
                placeholder="What do you want to report? — try “committed spend by department for 2027”"
                aria-label="What do you want to report?"
              />
              <button className="btn btn-primary" type="submit">
                Generate
              </button>
            </form>
          </div>
          <div className="card" data-testid="report-card">
            <div className="ch">
              <div>
                <h2>{custom ?? report.question}</h2>
                <p>
                  {custom
                    ? "Simulated"
                    : `Last run ${when(report.id, report.lastRun)} · from ${data.contractCount} contracts · every figure links to its contracts`}
                </p>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {custom ? null : (
                  <button className="btn btn-sm btn-outline" onClick={() => run(report.id)}>
                    <i className="fa-solid fa-rotate-right" />
                    Run again
                  </button>
                )}
                <button className="btn btn-sm btn-primary" onClick={() => toast(SIMULATED)}>
                  <i className="fa-regular fa-file-powerpoint" />
                  Export to PowerPoint
                </button>
              </div>
            </div>
            {loading ? (
              <div className="empty">
                <div className="typing">
                  <span />
                  <span />
                  <span />
                </div>
                <p>Reading contracts and building the dashboard</p>
              </div>
            ) : custom ? (
              <div className="alert a-gray" data-testid="report-simulated">
                <i className="fa-solid fa-flask" />
                <span>
                  Simulated in this slice. Only the saved reports and the example question “
                  {EXAMPLE_QUESTION}” are available; a new question is not planned or run here.
                </span>
              </div>
            ) : (
              <Dash d={report.dashboard} />
            )}
          </div>
        </div>
      </div>
    </>
  );
}
