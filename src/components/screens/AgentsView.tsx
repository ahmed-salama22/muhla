"use client";

import { useState } from "react";
import { DrawerHead } from "@/components/DrawerHead";
import { PageHeader } from "@/components/PageHeader";
import { useShell } from "@/components/shell/ShellContext";
import { SIMULATED } from "@/lib/simulated";
import type { AgentCard } from "@/lib/screens/org-screens";

// Agents (01 §4.11, Simulated; prototype pAgents and agentDrawer). Everything that would change or run an agent
// shows the Simulated toast; the drawer is a form that saves nothing.
const TRIG_CUSTOM = "Custom (describe it)";
const TRIG = [
  "Days before an opt-out deadline",
  "Days before a renewal or end date",
  "Days before a guarantee or insurance expires",
  "An obligation is due or overdue",
  "A new contract is signed on Signit",
  "A new contract is uploaded",
  "An extracted term matches a condition",
  "A contract breaks the playbook",
  "A law or knowledge base document changes",
  "A vendor goes above a share of category spend",
  "On a schedule (daily, weekly, monthly)",
  TRIG_CUSTOM,
];
const ACT = [
  "Slack message",
  "Microsoft Teams message",
  "Gmail email to my team",
  "Gmail draft to the vendor (a person sends it)",
  "Task in Mohla",
];

function AgentDrawer({ a }: { a: AgentCard | null }) {
  const { toast } = useShell();
  const isCustom = !!a && !TRIG.includes(a.trigger);
  const [trig, setTrig] = useState(isCustom ? TRIG_CUSTOM : (a?.trigger ?? TRIG[0]!));
  const custom = trig === TRIG_CUSTOM;
  const act = a
    ? (ACT.find((t) => a.sendsTo.toLowerCase().startsWith(t.split(" ")[0]!.toLowerCase())) ??
      ACT[0])
    : ACT[0];
  return (
    <>
      <DrawerHead
        title={a ? "Edit agent" : "New agent"}
        sub="Runs on its own and sends the result where you work"
      />
      <div className="db" data-testid="agent-drawer">
        <div className="fld">
          <label htmlFor="aName">Name</label>
          <input
            className="inp"
            id="aName"
            defaultValue={a?.name ?? ""}
            placeholder="For example: Renewal heads-up"
          />
        </div>
        <div className="fld">
          <label htmlFor="aTrig">Trigger</label>
          <select className="sel" id="aTrig" value={trig} onChange={(e) => setTrig(e.target.value)}>
            {TRIG.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          {custom ? (
            <input
              className="inp"
              defaultValue={isCustom ? a?.trigger : ""}
              placeholder="For example: a contract above SAR 1M is signed with no liability cap"
            />
          ) : null}
          <span className="help">
            {custom
              ? "Written in your own words. Mohla checks it once a day against every contract it has read."
              : a
                ? `Current: ${a.trigger}`
                : ""}
          </span>
        </div>
        {custom ? null : (
          <div className="fld">
            <label htmlFor="aCond">Only if</label>
            <input
              className="inp"
              id="aCond"
              defaultValue={a && !isCustom ? a.condition : ""}
              placeholder="For example: contract value above SAR 500K, IT department"
            />
          </div>
        )}
        <div className="fld">
          <label htmlFor="aTask">Task</label>
          <textarea
            className="inp"
            id="aTask"
            defaultValue={a?.task ?? ""}
            placeholder="Write what the agent should do, as you would ask a colleague"
          />
        </div>
        <div className="fld">
          <label htmlFor="aAct">Send result to</label>
          <select className="sel" id="aAct" defaultValue={act}>
            {ACT.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="fld">
          <label htmlFor="aTo">Recipient</label>
          <input
            className="inp"
            id="aTo"
            placeholder="#procurement, a person, or an email address"
          />
        </div>
        <div className="alert a-gray">
          <i className="fa-solid fa-lock" />
          <span>
            Messages to vendors are always saved as drafts. A person reviews and sends them.
          </span>
        </div>
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={() => toast(SIMULATED)}>
          Test run
        </button>
        <button className="btn btn-primary" onClick={() => toast(SIMULATED)}>
          Save agent
        </button>
      </div>
    </>
  );
}

export function AgentsView({ agents }: { agents: AgentCard[] }) {
  const shell = useShell();
  return (
    <>
      <PageHeader
        title="Agents"
        sub="Work that runs on its own and reaches you in Slack, Teams or email"
        right={
          <button
            className="btn btn-primary"
            onClick={() => shell.openDrawer(<AgentDrawer a={null} />)}
          >
            <i className="fa-solid fa-plus" />
            New agent
          </button>
        }
      />
      <div className="alert a-info">
        <i className="fa-solid fa-shield-halved" />
        <span>
          Agents message your own team. Anything addressed to a vendor is saved as a draft for a
          person to send.
        </span>
      </div>
      <div className="agrid">
        {agents.map((a) => (
          <div className="acard" key={a.id} data-testid="agent-card">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 12,
              }}
            >
              <h3>
                <i className="fa-solid fa-robot" style={{ color: "var(--primary)" }} />
                {a.name}
              </h3>
              <label className={`tg ${a.on ? "on" : ""}`} onClick={() => shell.toast(SIMULATED)}>
                <span className="tr" />
                {a.on ? "On" : "Off"}
              </label>
            </div>
            <div className="arow">
              <span>Trigger</span>
              <span>{a.trigger}</span>
            </div>
            <div className="arow">
              <span>Only if</span>
              <span>{a.condition}</span>
            </div>
            <div className="arow">
              <span>Task</span>
              <span>{a.task}</span>
            </div>
            <div className="arow">
              <span>Sends to</span>
              <span>{a.sendsTo}</span>
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderTop: "1px solid var(--bd)",
                paddingTop: 12,
              }}
            >
              <span className="muted sm">Last run: {a.last}</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-sm btn-outline" onClick={() => shell.toast(SIMULATED)}>
                  Test run
                </button>
                <button
                  className="btn btn-sm btn-flat"
                  onClick={() => shell.openDrawer(<AgentDrawer a={a} />)}
                >
                  Edit
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
