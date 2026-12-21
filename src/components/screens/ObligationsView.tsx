"use client";

import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/PageHeader";
import { ObligationDrawer } from "@/components/renewals/EventDrawer";
import { useShell } from "@/components/shell/ShellContext";
import { daysBetween } from "@/lib/dates/days";
import { formatDate as fd, formatMoney as money } from "@/lib/format";
import type { ObligationRow } from "@/lib/screens/obligations";

// Obligations (01 §4.8, Simulated; prototype pObligations). Read-only: the drawer is the one Renewals uses.
const OB = {
  upcoming: ["Upcoming", "b-gray"],
  due: ["Due soon", "b-warn"],
  overdue: ["Overdue", "b-err"],
  done: ["Done", "b-ok"],
} as const;
const OTYPE: Record<string, string> = { service_level: "SLA" };
const otype = (t: string) => OTYPE[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export function ObligationsView({ rows: all, today }: { rows: ObligationRow[]; today: string }) {
  const shell = useShell();
  const [dir, setDir] = useState<"all" | "ours" | "theirs">("all");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const days = (d: string | null) => (d ? daysBetween(today, d) : 9999);
  const open = all.filter((o) => o.status !== "done");
  const in30 = open.filter((o) => days(o.due) >= 0 && days(o.due) <= 30).length;
  const rows = all.filter(
    (o) =>
      (dir === "all" || o.direction === dir) &&
      (!status || o.status === status) &&
      (!q || `${o.title} ${o.vendor}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <PageHeader
        title="Obligations"
        sub="What we and our vendors must do, extracted from every contract"
        right={
          <button
            className="btn btn-outline"
            onClick={() => shell.ask("Which obligations are due in the next 30 days?")}
          >
            <i className="fa-solid fa-wand-magic-sparkles" />
            Ask
          </button>
        }
      />
      <div className="kpis">
        <div className="kpi">
          <div className="l">Overdue</div>
          <div className="v" style={{ color: "var(--err)" }}>
            {open.filter((o) => o.status === "overdue").length}
          </div>
          <div className="h">Needs action now</div>
        </div>
        <div className="kpi">
          <div className="l">Due in 30 days</div>
          <div className="v">{in30}</div>
          <div className="h">
            Across {new Set(open.filter((o) => days(o.due) <= 30).map((o) => o.contractId)).size}{" "}
            contracts
          </div>
        </div>
        <div className="kpi">
          <div className="l">Ours, open</div>
          <div className="v">{open.filter((o) => o.direction === "ours").length}</div>
          <div className="h">Things we must do</div>
        </div>
        <div className="kpi">
          <div className="l">Theirs, open</div>
          <div className="v">{open.filter((o) => o.direction === "theirs").length}</div>
          <div className="h">Things vendors must do</div>
        </div>
      </div>
      <div className="toolbar">
        <div className="seg2">
          {(
            [
              ["all", "All"],
              ["ours", "Ours"],
              ["theirs", "Theirs"],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={dir === k ? "on" : ""} onClick={() => setDir(k)}>
              {l}
            </button>
          ))}
        </div>
        <select
          className="sel"
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">All statuses</option>
          {Object.entries(OB).map(([k, [l]]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <div className="search">
          <i className="fa-solid fa-magnifying-glass" />
          <input
            placeholder="Search obligations"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="twrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: "30%" }}>Obligation</th>
              <th>Type</th>
              <th>Whose</th>
              <th>Contract</th>
              <th>Owner</th>
              <th>Due</th>
              <th>Status</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const d = days(o.due);
              return (
                <tr
                  key={o.id}
                  className="clk"
                  data-testid="obligation-row"
                  onClick={() =>
                    shell.openDrawer(
                      <ObligationDrawer
                        o={o}
                        vendor={o.vendor}
                        contractTitle={o.contractTitle}
                        today={today}
                      />,
                    )
                  }
                >
                  <td className="t1">
                    {o.title}
                    <span className="s2">
                      {[o.recurrence, o.amount ? money(o.amount) : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td>{otype(o.type)}</td>
                  <td>{o.direction === "ours" ? "Ours" : "Theirs"}</td>
                  <td>{o.vendor}</td>
                  <td>{o.owner ?? "—"}</td>
                  <td className="nowrap">
                    {fd(o.due)}
                    <span className="s2">
                      {o.status === "done" || !o.due
                        ? ""
                        : d < 0
                          ? `${-d} days ago`
                          : `in ${d} days`}
                    </span>
                  </td>
                  <td>
                    <span className={`badge ${OB[o.status][1]}`}>{OB[o.status][0]}</span>
                  </td>
                  <td>
                    {o.source ? (
                      <Link
                        className="lnk sm"
                        href={o.source.href}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {o.source.label.split(", ")[0]}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
