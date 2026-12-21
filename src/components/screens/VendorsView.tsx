"use client";

import Link from "next/link";
import { DrawerHead } from "@/components/DrawerHead";
import { PageHeader } from "@/components/PageHeader";
import { useShell } from "@/components/shell/ShellContext";
import { formatDate as fd, formatMoney as money } from "@/lib/format";
import { SIMULATED } from "@/lib/simulated";
import type { VendorRow } from "@/lib/screens/vendors";

// Vendors (01 §4.9, Simulated; prototype pVendors and vendorDrawer). Read-only; exports and the brief toast.
function VendorDrawer({ v, contractCount }: { v: VendorRow; contractCount: number }) {
  const shell = useShell();
  return (
    <>
      <DrawerHead
        title={v.name}
        sub={[v.category, v.cr ? `CR ${v.cr}` : null, v.city].filter(Boolean).join(" · ")}
      />
      <div className="db" data-testid="vendor-drawer">
        <div className="kpis k3">
          <div className="kpi bd">
            <div className="l">Yearly value</div>
            <div className="v" style={{ fontSize: 20 }}>
              {money(v.value)}
            </div>
          </div>
          <div className="kpi bd">
            <div className="l">Share of category</div>
            <div className="v" style={{ fontSize: 20 }}>
              {v.share != null ? `${v.share}%` : "—"}
            </div>
          </div>
          <div className="kpi bd">
            <div className="l">Contracts</div>
            <div className="v" style={{ fontSize: 20 }}>
              {contractCount}
            </div>
          </div>
        </div>
        <div className="sec">
          <h3>Contacts</h3>
          {v.contacts.map((ct) => (
            <div
              key={ct.name}
              style={{ padding: "8px 0", borderBottom: "1px solid var(--bd-subtle)" }}
            >
              <b>{ct.name}</b> <span className="muted">· {ct.role}</span>
              <div className="muted sm">
                {ct.email}
                {ct.phone ? ` · ${ct.phone}` : ""}
              </div>
            </div>
          ))}
        </div>
        <div className="sec">
          <h3>Contracts</h3>
          {v.contracts.map((c) => (
            <div
              key={c.id}
              style={{
                padding: "10px 0",
                borderBottom: "1px solid var(--bd-subtle)",
                display: "flex",
                gap: 10,
                alignItems: "center",
              }}
            >
              <div style={{ flex: 1 }}>
                <b>{c.title}</b>
                <div className="muted sm">
                  {c.type} · {money(c.value)}
                  {c.keyLabel ? ` · ${c.keyLabel} ${fd(c.keyDate)}` : ""}
                </div>
              </div>
              {c.masterDocId ? (
                <Link
                  className="btn btn-sm btn-outline"
                  href={`/documents/${c.masterDocId}`}
                  onClick={shell.closeAll}
                >
                  Open
                </Link>
              ) : null}
            </div>
          ))}
        </div>
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={() => shell.toast(SIMULATED)}>
          <i className="fa-solid fa-download" />
          Export
        </button>
        <button className="btn btn-primary" onClick={() => shell.toast(SIMULATED)}>
          Renewal brief
        </button>
      </div>
    </>
  );
}

export function VendorsView({ rows, contractCount }: { rows: VendorRow[]; contractCount: number }) {
  const shell = useShell();
  return (
    <>
      <PageHeader
        title="Vendors"
        sub={`${rows.length} vendors from ${contractCount} contracts`}
        right={
          <button className="btn btn-outline" onClick={() => shell.toast(SIMULATED)}>
            <i className="fa-solid fa-download" />
            Export CSV
          </button>
        }
      />
      <div className="twrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: "24%" }}>Vendor</th>
              <th>Category</th>
              <th className="num">Contracts</th>
              <th className="num">Yearly value</th>
              <th className="num">Share of category</th>
              <th>Next date</th>
              <th>Primary contact</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr
                key={v.id}
                className="clk"
                data-testid="vendor-row"
                onClick={() =>
                  shell.openDrawer(<VendorDrawer v={v} contractCount={v.contracts.length} />)
                }
              >
                <td className="t1">
                  {v.name}
                  <span className="s2">
                    {[v.cr ? `CR ${v.cr}` : null, v.city].filter(Boolean).join(" · ")}
                  </span>
                </td>
                <td>{v.category}</td>
                <td className="num">{v.contracts.length}</td>
                <td className="num">{money(v.value)}</td>
                <td className="num">{v.share != null ? `${v.share}%` : "—"}</td>
                <td className="nowrap">
                  {v.next ? fd(v.next.date) : "—"}
                  <span className="s2">{v.next?.label}</span>
                </td>
                <td>
                  {v.contacts[0]?.name ?? "—"}
                  <span className="s2">{v.contacts[0]?.role}</span>
                </td>
                <td>
                  {v.share != null && v.share > 50 ? (
                    <>
                      <span className="badge b-warn">Concentration</span>{" "}
                    </>
                  ) : null}
                  {v.critical ? <span className="badge b-gray">Critical service</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
