"use client";

import { useRouter } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { PageHeader } from "@/components/PageHeader";
import { useShell } from "@/components/shell/ShellContext";
import { formatDate as fd } from "@/lib/format";
import {
  DEFAULT_ON,
  GROUPS,
  GROUP_COLOR,
  GROUP_LABEL,
  GROUP_TIP,
  displayLabel,
  groupOf,
  type EventGroup,
} from "@/lib/renewals/legend";
import type { RenewalEvent, RenewalsData } from "@/lib/renewals/queries";
import { summarySegments } from "@/lib/renewals/summary";
import { EventDrawer, ObligationDrawer } from "./EventDrawer";
import { RulesModal } from "./RulesModal";

// Renewals (01 §4.7), a port of the prototype's pRenewals: summary card, legend, Calendar and Timeline.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const YEARS = [2026, 2027, 2028];
const utc = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));

export function RenewalsView({ data }: { data: RenewalsData }) {
  const shell = useShell();
  const router = useRouter();
  const [view, setView] = useState<"calendar" | "timeline">("calendar");
  const [year, setYear] = useState(2027);
  const [on, setOn] = useState<Record<EventGroup, boolean>>(DEFAULT_ON);
  const [rules, setRules] = useState(data.rules);
  const { events, contracts, summary, today } = data;

  const openRules = () =>
    shell.openModal(
      <RulesModal
        initial={rules}
        onChanged={(next) => {
          setRules(next);
          router.refresh();
        }}
      />,
      {
        wide: true,
      },
    );
  const openEvent = (contractId: string, obligationId?: string | null) => {
    const c = contracts[contractId];
    if (!c) return;
    const o = obligationId ? data.obligations[obligationId] : undefined;
    if (o)
      return shell.openDrawer(
        <ObligationDrawer o={o} vendor={c.vendor} contractTitle={c.title} today={today} />,
      );
    shell.openDrawer(
      <EventDrawer c={c} events={events} rules={rules} today={today} onRules={openRules} />,
    );
  };

  const right = (
    <>
      <div className="seg2">
        <button className={view === "calendar" ? "on" : ""} onClick={() => setView("calendar")}>
          <i className="fa-regular fa-calendar" />
          Calendar
        </button>
        <button className={view === "timeline" ? "on" : ""} onClick={() => setView("timeline")}>
          <i className="fa-solid fa-bars-staggered" />
          Timeline
        </button>
      </div>
      <select
        className="sel"
        id="year"
        aria-label="Year"
        value={year}
        onChange={(e) => setYear(Number(e.target.value))}
      >
        {YEARS.map((y) => (
          <option key={y}>{y}</option>
        ))}
      </select>
      <button className="btn btn-outline" onClick={openRules}>
        <i className="fa-regular fa-bell" />
        Reminder rules
      </button>
    </>
  );

  const inYear = (s: string) => s.startsWith(String(year));
  const visible = (e: RenewalEvent) => {
    const g = groupOf(e.type);
    return !!g && on[g];
  };
  const yev = events.filter((e) => visible(e) && inYear(e.date));

  return (
    <>
      <PageHeader
        title="Renewals"
        sub="Every date a decision is due, with the days left to act"
        right={right}
      />
      <div className="card" data-testid="summary-card">
        <div className="ch">
          <div>
            <h2>
              <i
                className="fa-solid fa-wand-magic-sparkles"
                style={{ color: "var(--primary)", marginRight: 8 }}
              />
              Next {summary.days} days, summarised by Mohla
            </h2>
            <p>
              Generated today from {data.contractCount} contracts · {fd(today)}
            </p>
          </div>
          <button
            className="btn btn-sm btn-outline"
            onClick={() => shell.ask("What needs a decision in the next 90 days?", null)}
          >
            Ask a follow-up
          </button>
        </div>
        <p style={{ fontSize: 15, lineHeight: "23px", color: "var(--tx1)" }} data-testid="summary">
          {summarySegments(summary).map((s, i) => (s.bold ? <b key={i}>{s.text}</b> : s.text))}
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {summary.chips.map((c, i) => (
            <button
              key={i}
              className="qchip"
              data-testid="summary-chip"
              onClick={() => openEvent(c.contractId)}
            >
              <span className="dot" style={{ background: GROUP_COLOR[c.group], marginRight: 6 }} />
              {c.vendor} · {fd(c.date)}
            </button>
          ))}
        </div>
      </div>
      <div className="legend" style={{ margin: "4px 0 12px" }}>
        {GROUPS.map((g) => (
          <label
            key={g}
            title={GROUP_TIP[g]}
            style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "help" }}
          >
            <input
              type="checkbox"
              style={{ cursor: "pointer" }}
              checked={on[g]}
              onChange={(e) => setOn((o) => ({ ...o, [g]: e.target.checked }))}
            />
            <span className="dot" style={{ background: GROUP_COLOR[g] }} />
            {GROUP_LABEL[g]}
          </label>
        ))}
      </div>
      {view === "calendar" ? (
        <Calendar year={year} today={today} events={yev} onOpen={openEvent} />
      ) : (
        <Timeline data={data} year={year} on={on} onOpen={openEvent} />
      )}
    </>
  );
}

function Calendar({
  year,
  today,
  events,
  onOpen,
}: {
  year: number;
  today: string;
  events: RenewalEvent[];
  onOpen: (contractId: string, obligationId?: string | null) => void;
}) {
  const nowMonth = today.startsWith(String(year)) ? Number(today.slice(5, 7)) - 1 : -1;
  return (
    <div className="yeargrid" data-testid="calendar">
      {MONL.map((name, m) => {
        const me = events.filter((e) => Number(e.date.slice(5, 7)) - 1 === m);
        return (
          <div key={m} className={`mbox ${m === nowMonth ? "now" : ""}`} data-testid="month">
            <h3>
              {name}{" "}
              <span>{me.length ? `${me.length} ${me.length === 1 ? "date" : "dates"}` : ""}</span>
            </h3>
            {me.length ? (
              me.map((e) => (
                <button
                  key={e.id}
                  className="ev"
                  data-testid="cal-event"
                  onClick={(x) => {
                    x.stopPropagation();
                    onOpen(e.contractId, e.obligationId);
                  }}
                >
                  <span className="d">{Number(e.date.slice(8, 10))}</span>
                  <span className="dot" style={{ background: GROUP_COLOR[groupOf(e.type)!] }} />
                  <span className="t">
                    <b>{e.vendor}</b>
                    {displayLabel(e)}
                  </span>
                </button>
              ))
            ) : (
              <div className="muted sm" style={{ padding: 6 }}>
                No dates
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Timeline({
  data,
  year,
  on,
  onOpen,
}: {
  data: RenewalsData;
  year: number;
  on: Record<EventGroup, boolean>;
  onOpen: (contractId: string, obligationId?: string | null) => void;
}) {
  const y0 = Date.UTC(year, 0, 1);
  const y1 = Date.UTC(year + 1, 0, 1);
  const P = (s: string) => Math.max(0, Math.min(100, ((utc(s) - y0) / (y1 - y0)) * 100));
  const inYear = (s: string) => utc(s) >= y0 && utc(s) < y1;
  const byContract = new Map<string, RenewalEvent[]>();
  for (const e of data.events)
    byContract.set(e.contractId, [...(byContract.get(e.contractId) ?? []), e]);
  // A row per contract with a contract date in the year (obligations alone do not make a row), in the
  // order contracts were added, as the prototype.
  const rank = new Map(data.contractOrder.map((id, i) => [id, i]));
  const rows = [...byContract.entries()]
    .filter(([, list]) =>
      list.some(
        (e) =>
          e.type !== "obligation" &&
          e.type !== "decision_window" &&
          (inYear(e.date) || (e.type === "option_opens" && e.endDate && inYear(e.endDate))),
      ),
    )
    .sort(([a], [b]) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
  const todayIn = inYear(data.today);
  return (
    <>
      <div className="tl" data-testid="timeline">
        <div className="tlg">
          <div className="tlh">Contract</div>
          <div className="tlm">
            {MON.map((m) => (
              <div key={m}>{m}</div>
            ))}
          </div>
          {rows.map(([cid, list]) => {
            const c = data.contracts[cid];
            if (!c) return null;
            const bars: ReactNode[] = [];
            for (const e of list) {
              if (e.type === "decision_window" && on.optout && e.endDate) {
                if (utc(e.endDate) >= y0 && utc(e.date) < y1) {
                  const l = P(e.date);
                  const w = Math.max(1.5, P(e.endDate) - l);
                  bars.push(
                    <div
                      key={e.id}
                      className="bar"
                      data-testid="bar-window"
                      title={`Decision window · ${fd(e.date)} to ${fd(e.endDate)}`}
                      onClick={(x) => {
                        x.stopPropagation();
                        onOpen(cid);
                      }}
                      style={{
                        left: `${l}%`,
                        width: `${w}%`,
                        background: "#FEF7F2",
                        color: "#A64C01",
                        boxShadow: "inset 0 0 0 1px #F8C7A1",
                      }}
                    >
                      {w > 8 ? "Decision window" : ""}
                    </div>,
                  );
                }
              } else if (e.type === "option_opens" && on.option && e.endDate) {
                if (utc(e.endDate) >= y0 && utc(e.date) < y1) {
                  const l = P(e.date);
                  const w = Math.max(1.5, P(e.endDate) - l);
                  bars.push(
                    <div
                      key={e.id}
                      className="bar"
                      data-testid="bar-option"
                      onClick={(x) => {
                        x.stopPropagation();
                        onOpen(cid);
                      }}
                      style={{
                        left: `${l}%`,
                        width: `${w}%`,
                        background: "#F1F5F9",
                        color: "#334155",
                        boxShadow: "inset 0 0 0 1px #CBD5E1",
                      }}
                    >
                      Break option
                    </div>,
                  );
                }
              }
            }
            for (const e of list) {
              const g = groupOf(e.type);
              if (!g || g === "option" || !on[g] || !inYear(e.date)) continue;
              const ob = g === "obligation";
              bars.push(
                <div
                  key={`mk-${e.id}`}
                  className="mk"
                  data-testid={ob ? "mk-obligation" : `mk-${e.type}`}
                  title={`${ob ? e.label : displayLabel(e)} · ${fd(e.date)}`}
                  onClick={(x) => {
                    x.stopPropagation();
                    onOpen(cid, e.obligationId);
                  }}
                  style={{
                    left: `${P(e.date)}%`,
                    background: GROUP_COLOR[g],
                    ...(ob ? { width: 11, height: 11, top: 16 } : {}),
                  }}
                />,
              );
            }
            return (
              <Fragment key={cid}>
                <div className="tlr" data-testid="tl-row" onClick={() => onOpen(cid)}>
                  <b>{c.vendor}</b>
                  <span>{c.title}</span>
                </div>
                <div className="tlc">{bars}</div>
              </Fragment>
            );
          })}
          <TodayLine today={data.today} year={year} pct={todayIn ? P(data.today) : null} />
        </div>
      </div>
      <p className="muted sm" style={{ marginTop: 8 }}>
        The decision window opens 120 days before each opt-out deadline. Diamonds mark the dates;
        hover for details, click for the full record.
      </p>
    </>
  );
}

/** One dashed line for today across the month header and every row; an edge marker when today is in another year. */
function TodayLine({ today, year, pct }: { today: string; year: number; pct: number | null }) {
  const label = `Today · ${fd(today)}`;
  if (pct === null) {
    const after = year > Number(today.slice(0, 4));
    return (
      <div className={`tl-today-edge ${after ? "start" : "end"}`} data-testid="tl-today-edge">
        {after ? `◂ ${label}` : `${label} ▸`}
      </div>
    );
  }
  const anchor = pct > 85 ? "right" : pct < 15 ? "left" : "center";
  return (
    <div
      className="tl-today"
      data-testid="tl-today"
      title={label}
      style={{ left: `calc(240px + (100% - 240px) * ${pct / 100})` }}
    >
      <span className={anchor}>{label.replace(/ \d{4}$/, "")}</span>
    </div>
  );
}
