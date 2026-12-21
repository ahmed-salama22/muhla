"use client";

import Link from "next/link";
import { DrawerHead } from "@/components/DrawerHead";
import { useShell } from "@/components/shell/ShellContext";
import { daysBetween } from "@/lib/dates/days";
import { obligationStatus } from "@/lib/dates/engine";
import { ruleApplies, ruleSentence } from "@/lib/dates/reminders";
import { formatDate as fd, formatMoney as money } from "@/lib/format";
import { SIMULATED } from "@/lib/simulated";
import type {
  Cite,
  DrawerContract,
  DrawerObligation,
  ReminderRule,
  RenewalEvent,
} from "@/lib/renewals/queries";

// Port of the prototype's evDrawer (contract events) and oblDrawer (obligation events).
function CiteChip({ c }: { c?: Cite }) {
  if (!c) return null;
  return (
    <Link className="cite" href={c.href} title={c.title}>
      {c.n}
    </Link>
  );
}

export function EventDrawer({
  c,
  events,
  rules,
  today,
  onRules,
}: {
  c: DrawerContract;
  events: RenewalEvent[];
  rules: ReminderRule[];
  today: string;
  onRules: () => void;
}) {
  const shell = useShell();
  const scope = { department: c.department, value: c.annualValue ?? c.totalValue };
  const mine = events.filter((e) => e.contractId === c.id);
  const applies = rules.filter((r) => mine.some((e) => ruleApplies(r, e, scope)));
  const oo = c.optOut;
  const left = (d: number) => (d >= 0 ? `${d} days left` : `passed ${-d} days ago`);
  return (
    <>
      <DrawerHead title={c.vendor} sub={`${c.title} · ${c.type}`} />
      <div className="db" data-testid="event-drawer">
        <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          <span className={`badge ${c.status.cls}`} title={c.status.title}>
            {c.status.label}
          </span>
          {c.signit ? <span className="badge b-pri">Signed on Signit</span> : null}
        </div>
        <div className="sec">
          <h3>Dates</h3>
          <dl className="kv">
            <dt>Start</dt>
            <dd>{fd(c.start)}</dd>
            <dt>End or renewal</dt>
            <dd>
              {fd(c.end)} <CiteChip c={c.cites.term} />
            </dd>
            {c.autoRenew ? (
              <>
                <dt>Auto-renewal</dt>
                <dd>
                  {c.renewalTermMonths ? `${c.renewalTermMonths} months` : "Yes"}{" "}
                  <CiteChip c={c.cites.renewal} />
                </dd>
                <dt>Notice period</dt>
                <dd>
                  {c.noticeDays != null ? `${c.noticeDays} days` : "—"}
                  {c.noticeOther != null ? (
                    <>
                      {" "}
                      <span className="badge b-err">English says {c.noticeOther}</span>
                    </>
                  ) : null}
                </dd>
                {oo ? (
                  <>
                    <dt>Opt-out deadline</dt>
                    <dd data-testid="drawer-optout">
                      <b>{fd(oo.date)}</b> · {left(daysBetween(today, oo.date))}
                      <br />
                      <span className="muted sm">Calculated: {oo.basis}</span>
                    </dd>
                  </>
                ) : null}
              </>
            ) : null}
            {c.breakFrom ? (
              <>
                <dt>Break option</dt>
                <dd>
                  {fd(c.breakFrom)} to <b>{fd(c.breakTo)}</b> <CiteChip c={c.cites.break} />
                </dd>
              </>
            ) : null}
            {c.guaranteeExpiry ? (
              <>
                <dt>Guarantee expires</dt>
                <dd>
                  <b>{fd(c.guaranteeExpiry)}</b> · {money(c.guaranteeAmount)}{" "}
                  <CiteChip c={c.cites.guarantee} />
                </dd>
              </>
            ) : null}
          </dl>
        </div>
        <div className="sec">
          <h3>Money</h3>
          <dl className="kv">
            <dt>Value</dt>
            <dd>
              {c.annualValue
                ? `${money(c.annualValue)} a year`
                : c.totalValue
                  ? `${money(c.totalValue)} total`
                  : "—"}
            </dd>
            <dt>Increase on renewal</dt>
            <dd>
              {c.increasePct == null
                ? "—"
                : `${c.increasePct}%${c.increaseCapPct ? ", capped" : c.increasePct ? ", no cap" : ""}`}
            </dd>
            <dt>Payment</dt>
            <dd>{c.payment ?? "—"}</dd>
          </dl>
        </div>
        <div className="sec">
          <h3>People</h3>
          <dl className="kv">
            <dt>Owner</dt>
            <dd>{[c.owner, c.ownerRole].filter(Boolean).join(", ") || "—"}</dd>
            <dt>Vendor contact</dt>
            <dd>
              {c.contactName}
              {c.contactEmail ? (
                <>
                  <br />
                  <span className="muted sm">{c.contactEmail}</span>
                </>
              ) : null}
            </dd>
          </dl>
        </div>
        <div className="sec" data-testid="drawer-reminders">
          <h3>Reminders</h3>
          {applies.length ? (
            <ul className="bl">
              {applies.map((r) => (
                <li key={r.id}>{ruleSentence(r)}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">No reminder rule applies.</p>
          )}
          <button className="lnk sm" style={{ marginTop: 8 }} onClick={onRules}>
            Edit reminder rules
          </button>
        </div>
      </div>
      <div className="df">
        {c.masterDocId ? (
          <Link
            className="btn btn-outline"
            href={`/documents/${c.masterDocId}`}
            onClick={shell.closeAll}
          >
            Open contract
          </Link>
        ) : null}
        <button
          className="btn btn-primary"
          onClick={() => {
            shell.closeAll();
            shell.openBrief(c.id, c.vendor);
          }}
        >
          <i className="fa-solid fa-wand-magic-sparkles" />
          Renewal brief
        </button>
      </div>
    </>
  );
}

const OB = {
  upcoming: ["Upcoming", "b-gray"],
  due: ["Due soon", "b-warn"],
  overdue: ["Overdue", "b-err"],
  done: ["Done", "b-ok"],
} as const;

const OTYPE: Record<string, string> = { service_level: "SLA" };
const otype = (t: string) => OTYPE[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export function ObligationDrawer({
  o,
  vendor,
  contractTitle,
  today,
}: {
  o: DrawerObligation;
  vendor: string;
  contractTitle: string;
  today: string;
}) {
  const shell = useShell();
  const st = obligationStatus({ dueDate: o.due, doneAt: o.doneAt }, today);
  const d = o.due ? daysBetween(today, o.due) : null;
  return (
    <>
      <DrawerHead title={o.title} sub={`${vendor} · ${contractTitle}`} />
      <div className="db" data-testid="obligation-drawer">
        <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          <span className={`badge ${OB[st][1]}`}>{OB[st][0]}</span>
          <span className="badge b-gray">{o.direction === "ours" ? "Ours" : "Theirs"}</span>
          <span className="badge b-gray">{otype(o.type)}</span>
        </div>
        <dl className="kv">
          <dt>Due</dt>
          <dd>
            {fd(o.due)}
            {st !== "done" && d != null
              ? ` · ${d < 0 ? `${-d} days overdue` : `in ${d} days`}`
              : ""}
          </dd>
          <dt>Repeats</dt>
          <dd>{o.recurrence ?? "—"}</dd>
          {o.amount ? (
            <>
              <dt>Amount</dt>
              <dd>{money(o.amount)}</dd>
            </>
          ) : null}
          <dt>Owner</dt>
          <dd>{o.owner ?? "—"}</dd>
          <dt>Counterparty</dt>
          <dd>{vendor}</dd>
          <dt>If missed</dt>
          <dd>{o.consequence ?? "—"}</dd>
          <dt>Source</dt>
          <dd>
            {o.source ? (
              <Link className="lnk" href={o.source.href} onClick={shell.closeAll}>
                {o.source.label}
              </Link>
            ) : (
              "—"
            )}
          </dd>
        </dl>
        <div className="sec" style={{ marginTop: 20 }}>
          <h3>Evidence</h3>
          <div className="drop" style={{ padding: 16 }}>
            <p className="muted">Attach a receipt, report or email to close this obligation.</p>
          </div>
        </div>
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={() => shell.toast(SIMULATED)}>
          Remind owner
        </button>
        {st === "done" ? null : (
          <button className="btn btn-primary" onClick={() => shell.toast(SIMULATED)}>
            Mark done
          </button>
        )}
      </div>
    </>
  );
}
