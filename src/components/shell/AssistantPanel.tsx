"use client";

import { useEffect, useRef, useState } from "react";
import type { Role } from "@/lib/roles";
import { AnswerView } from "../assistant/AnswerView";
import type { AssistantState } from "../assistant/useAssistant";

// The Assistant panel (01 §4.6; prototype renderAsst). Built: the renewal brief. Free questions are routed
// by the server and answer "Simulated in this slice".
const SUG: Record<Role, string[]> = {
  legal: [
    "Which contracts have no liability cap?",
    "Where can we terminate for convenience?",
    "Which vendors handle personal data without a data protection clause?",
  ],
  procurement: [
    "What needs a decision in the next 90 days?",
    "Renewal brief for Hayat Facilities",
    "Which contracts have uncapped price increases?",
  ],
  executive: [
    "What needs a decision in the next 90 days?",
    "Which obligations are due in the next 30 days?",
    "Renewal brief for Rihla Cloud",
  ],
};
const SUG_CONTRACT = [
  "Renewal brief for this contract",
  "What are the termination rights?",
  "What obligations are due?",
];

export function AssistantPanel({ state, role }: { state: AssistantState; role: Role }) {
  const { open, scope, msgs } = state;
  const [count, setCount] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || count != null) return;
    void fetch("/api/contracts")
      .then((r) => (r.ok ? (r.json() as Promise<{ total: number }>) : null))
      .then((j) => j && setCount(j.total))
      .catch(() => undefined);
  }, [open, count]);

  useEffect(() => {
    if (body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [msgs]);

  function submit() {
    const v = q.trim();
    if (!v) return;
    setQ("");
    state.ask(v);
  }

  const sug = scope ? SUG_CONTRACT : SUG[role];
  return (
    <aside
      className={`asst ${open ? "on" : ""}`}
      aria-label="Assistant"
      aria-hidden={!open}
      data-testid="assistant"
    >
      <div className="ah">
        <div className="aic">
          <i className="fa-solid fa-wand-magic-sparkles" />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>Assistant</b>
          <div className="ctx" data-testid="assistant-scope">
            {scope ? (
              <>
                Asking about {scope.vendor} ·{" "}
                <button className="lnk" onClick={state.clearScope}>
                  All contracts
                </button>
              </>
            ) : (
              `Asking across all ${count ?? ""}${count == null ? "" : " "}contracts`
            )}
          </div>
        </div>
        <button className="ibtn" onClick={state.clear} title="New chat" aria-label="New chat">
          <i className="fa-regular fa-pen-to-square" />
        </button>
        <button className="ibtn" onClick={() => state.setOpen(false)} aria-label="Close">
          <i className="fa-solid fa-xmark" />
        </button>
      </div>
      <div className="ab" ref={body}>
        {msgs.length ? (
          msgs.map((m) =>
            m.kind === "u" ? (
              <div key={m.id} className="msg-u">
                {m.text}
              </div>
            ) : (
              <div key={m.id} className="msg-a">
                <AnswerView a={m.answer} />
              </div>
            ),
          )
        ) : (
          <>
            <p className="muted">
              Answers come from your contracts only, and every fact links to the clause it came
              from.
            </p>
            <div className="sugs">
              {sug.map((x) => (
                <button key={x} className="sug" onClick={() => state.ask(x)}>
                  {x}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <form
        className="af"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="abox">
          <textarea
            placeholder="Ask about your contracts"
            aria-label="Ask about your contracts"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button className="btn btn-primary btn-sm" type="submit" aria-label="Send">
            <i className="fa-solid fa-arrow-up" />
          </button>
        </div>
      </form>
    </aside>
  );
}
