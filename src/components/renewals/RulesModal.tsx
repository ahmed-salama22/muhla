"use client";

import { useState } from "react";
import { DrawerHead } from "@/components/DrawerHead";
import { useShell } from "@/components/shell/ShellContext";
import { CHANNELS, EVENT_KINDS, NOTIFY, SCOPES } from "@/lib/dates/reminders";
import type { ReminderRule } from "@/lib/renewals/queries";

// Port of the prototype's rulesModal: the rules table and the add form. Rules are stored
// (POST/DELETE /api/reminder-rules); the dates engine plans `reminders` rows with status 'simulated'.
export function RulesModal({
  initial,
  onChanged,
}: {
  initial: ReminderRule[];
  onChanged: (rules: ReminderRule[]) => void;
}) {
  const shell = useShell();
  const [rules, setRules] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    days_before: "60",
    event_kind: "opt-out deadline",
    scope: "All contracts",
    notify: "Contract owner",
    channel: "Email",
  });

  async function reload() {
    const r = await fetch("/api/reminder-rules");
    if (!r.ok) return;
    const items = ((await r.json()) as { items: ReminderRule[] }).items;
    setRules(items);
    onChanged(items);
  }

  async function add() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/reminder-rules", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...form, days_before: Number(form.days_before) || 60 }),
    });
    setBusy(false);
    if (!r.ok) {
      const e = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(e?.error?.message ?? "Could not save the rule. Try again.");
      return;
    }
    await reload();
    shell.toast("Rule applied to every matching contract");
  }

  async function remove(id: string) {
    setBusy(true);
    const r = await fetch(`/api/reminder-rules/${id}`, { method: "DELETE" });
    setBusy(false);
    if (!r.ok) {
      setError("Could not delete the rule. Try again.");
      return;
    }
    await reload();
  }

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <DrawerHead title="Reminder rules" sub="Applied in bulk to every matching contract" />
      <div className="db" data-testid="rules-modal">
        <div className="twrap">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Applies to</th>
                <th>Notify</th>
                <th>Channel</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} data-testid="rule-row">
                  <td>
                    {r.daysBefore} days before {r.eventKind}
                  </td>
                  <td>{r.scope}</td>
                  <td>{r.notify}</td>
                  <td>{r.channel}</td>
                  <td className="num">
                    <button
                      className="ibtn"
                      aria-label="Delete rule"
                      disabled={busy}
                      onClick={() => remove(r.id)}
                    >
                      <i className="fa-regular fa-trash-can" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted sm" style={{ marginTop: 8 }}>
          Sending is simulated in this slice: Mohla plans each reminder for its date, nothing is
          sent.
          {rules.length ? ` ${rules.reduce((n, r) => n + r.planned, 0)} reminders planned.` : ""}
        </p>
        <h3 style={{ fontSize: 14, margin: "18px 0 10px" }}>Add a rule</h3>
        <div
          style={{
            display: "grid",
            // The prototype's grid clips the Channel select off the modal; minmax(0, …) keeps all five visible.
            gridTemplateColumns:
              "70px minmax(0, 1.4fr) minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 0.8fr)",
            gap: 8,
            alignItems: "end",
          }}
        >
          <div className="fld" style={{ margin: 0 }}>
            <label htmlFor="rDays">Days</label>
            <input
              className="inp"
              id="rDays"
              type="number"
              min={1}
              value={form.days_before}
              onChange={set("days_before")}
            />
          </div>
          <div className="fld" style={{ margin: 0 }}>
            <label htmlFor="rOf">Before</label>
            <select
              className="sel"
              style={{ width: "100%" }}
              id="rOf"
              value={form.event_kind}
              onChange={set("event_kind")}
            >
              {Object.keys(EVENT_KINDS).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="fld" style={{ margin: 0 }}>
            <label htmlFor="rScope">Applies to</label>
            <select
              className="sel"
              style={{ width: "100%" }}
              id="rScope"
              value={form.scope}
              onChange={set("scope")}
            >
              {SCOPES.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="fld" style={{ margin: 0 }}>
            <label htmlFor="rWho">Notify</label>
            <select
              className="sel"
              style={{ width: "100%" }}
              id="rWho"
              value={form.notify}
              onChange={set("notify")}
            >
              {NOTIFY.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
          <div className="fld" style={{ margin: 0 }}>
            <label htmlFor="rCh">Channel</label>
            <select
              className="sel"
              style={{ width: "100%" }}
              id="rCh"
              value={form.channel}
              onChange={set("channel")}
            >
              {CHANNELS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </div>
        </div>
        {error ? (
          <p className="sm" style={{ color: "var(--err, #C92316)", marginTop: 8 }} role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={shell.closeAll}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={add} disabled={busy}>
          Add rule
        </button>
      </div>
    </>
  );
}
