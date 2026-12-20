"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { filterRows, type ContractRow } from "@/lib/contracts/list-filter";
import { NOT_YET } from "../ToastButton";
import { useShell } from "../shell/ShellContext";
import { RowMenu } from "./RowMenu";

const STATUS_HELP =
  "Conflict to review: the Arabic and English wordings disagree. Needs review: some values Mohla read still need confirming in the contract. A countdown names the next date that needs a decision, red within 30 days and orange within 90. Active: nothing due in the next 90 days.";

// Port of the prototype's pRepository table: toolbar, filters, expandable families, status badges.
export function ContractsTable({ rows }: { rows: ContractRow[] }) {
  const router = useRouter();
  const shell = useShell();
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [department, setDepartment] = useState("");
  // The prototype starts with the first family (Hayat) open.
  const [expanded, setExpanded] = useState<Record<string, boolean>>(
    rows[0] ? { [rows[0].id]: true } : {},
  );
  const [menu, setMenu] = useState<{
    row: ContractRow;
    anchor: { top: number; left: number };
  } | null>(null);

  const types = useMemo(() => [...new Set(rows.map((r) => r.type))].sort(), [rows]);
  const depts = useMemo(() => [...new Set(rows.map((r) => r.department))].sort(), [rows]);
  const shown = filterRows(rows, { q, type, department });

  return (
    <>
      <div className="toolbar">
        <div className="search">
          <i className="fa-solid fa-magnifying-glass" />
          <input
            id="repoQ"
            placeholder="Search vendor, contract or type"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select
          className="sel"
          aria-label="Type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          {types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          className="sel"
          aria-label="Department"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
        >
          <option value="">All departments</option>
          {depts.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <div className="sp" style={{ flex: 1 }} />
        <span className="muted sm">Sorted by the next date to act</span>
      </div>
      <div className="twrap">
        <table className="wide">
          <thead>
            <tr>
              <th style={{ width: "28%" }}>Contract</th>
              <th>Department</th>
              <th>Contact person</th>
              <th className="num">Yearly value</th>
              <th>Renewal or end</th>
              <th title={STATUS_HELP}>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => {
              const open = !!expanded[c.id];
              return (
                <Fragment key={c.id}>
                  <tr
                    className="clk"
                    data-testid="contract-row"
                    onClick={() => setExpanded((e) => ({ ...e, [c.id]: !e[c.id] }))}
                  >
                    <td className="t1 cn">
                      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                        <i
                          className={`fa-solid fa-chevron-${open ? "down" : "right"} muted`}
                          style={{ fontSize: 11, marginTop: 4, width: 12 }}
                        />
                        <div>
                          {c.vendorName}
                          <span className="s2">
                            {c.title} · {c.type}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {c.department}
                      <span className="s2">{c.owner}</span>
                    </td>
                    <td>
                      {c.contactName}
                      <span className="s2">{c.contactEmail}</span>
                    </td>
                    <td className="num">
                      {c.value}
                      {c.oneOff && c.value !== "—" ? <span className="s2">one-off</span> : null}
                    </td>
                    <td className="nowrap">
                      {c.end}
                      <span className="s2">{c.renewal}</span>
                    </td>
                    <td>
                      <span className={`badge ${c.status.cls}`} title={c.status.title}>
                        {c.status.label}
                      </span>
                    </td>
                    <td className="num nowrap">
                      <button
                        className="btn btn-sm btn-poutline"
                        onClick={(e) => {
                          e.stopPropagation();
                          shell.toast(NOT_YET);
                        }}
                      >
                        <i className="fa-solid fa-wand-magic-sparkles" />
                        Renewal brief
                      </button>{" "}
                      <button
                        className="ibtn"
                        aria-label="More actions"
                        onClick={(e) => {
                          e.stopPropagation();
                          // Under the button, right-aligned, inside the frame (prototype rowMenu()).
                          const r = e.currentTarget.getBoundingClientRect();
                          const f = document.getElementById("frame")!.getBoundingClientRect();
                          setMenu({
                            row: c,
                            anchor: {
                              top: r.bottom - f.top + 4,
                              left: Math.max(8, r.right - f.left - 220),
                            },
                          });
                        }}
                      >
                        <i className="fa-solid fa-ellipsis-vertical" />
                      </button>
                    </td>
                  </tr>
                  {open &&
                    c.docs.map((d) => (
                      <tr
                        key={d.id}
                        className="sub clk"
                        data-testid="doc-row"
                        onClick={() => router.push(`/documents/${d.id}`)}
                      >
                        <td className="t1" colSpan={3}>
                          <i
                            className="fa-regular fa-file-lines muted"
                            style={{ marginRight: 8 }}
                          />
                          {d.name}
                          <span className="s2">
                            {d.kind} · {d.date} · {pagesLabel(d.pages)}
                          </span>
                        </td>
                        <td colSpan={3} className="muted sm">
                          Source: {c.source}
                        </td>
                        <td className="num">
                          <Link
                            className="lnk sm"
                            href={`/documents/${d.id}`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {menu && <RowMenu row={menu.row} anchor={menu.anchor} onClose={() => setMenu(null)} />}
    </>
  );
}

export function pagesLabel(n: number | null): string {
  return n == null ? "no fixed pages" : `${n} ${n === 1 ? "page" : "pages"}`;
}
