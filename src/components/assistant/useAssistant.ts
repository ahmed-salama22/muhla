"use client";

import { useCallback, useRef, useState } from "react";
import type { AskEvent, BriefView } from "@/lib/ask/brief";
import type { Citation } from "@/lib/ask/cite-check";
import { readAskStream } from "@/lib/ask/ndjson";

// The Assistant's conversation state (prototype S.msgs / S.asstCtx), held by the shell so it survives
// navigation (opening a citation in the viewer and coming back keeps the brief).

export interface Scope {
  contractId: string;
  vendor: string;
}

export interface Answer {
  pending: boolean;
  brief: BriefView | null;
  text: string | null;
  citations: Citation[];
  error: { code: string; message: string } | null;
  simulated: boolean;
}

export type Msg =
  { id: number; kind: "u"; text: string } | { id: number; kind: "a"; answer: Answer };

const EMPTY: Answer = {
  pending: true,
  brief: null,
  text: null,
  citations: [],
  error: null,
  simulated: false,
};

function apply(a: Answer, e: AskEvent): Answer {
  switch (e.type) {
    case "brief":
      return { ...a, brief: e.brief, citations: e.brief.citations };
    case "delta":
      return { ...a, text: (a.text ?? "") + e.text };
    case "citations":
      return { ...a, citations: e.citations };
    case "error":
      return { ...a, error: { code: e.code, message: e.message } };
    case "done":
      return { ...a, pending: false, simulated: !!e.simulated };
    default:
      return a;
  }
}

export function useAssistant() {
  const [open, setOpen] = useState(false);
  const [scope, setScopeState] = useState<Scope | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const nextId = useRef(1);
  const scopeRef = useRef<Scope | null>(null);
  const setScope = useCallback((s: Scope | null) => {
    scopeRef.current = s;
    setScopeState(s);
  }, []);

  const update = (id: number, f: (a: Answer) => Answer) =>
    setMsgs((list) =>
      list.map((m) => (m.id === id && m.kind === "a" ? { ...m, answer: f(m.answer) } : m)),
    );

  const send = useCallback(
    async (question: string, url: string, body: unknown) => {
      const uid = nextId.current++;
      const aid = nextId.current++;
      setMsgs((list) => [
        ...list,
        { id: uid, kind: "u", text: question },
        { id: aid, kind: "a", answer: EMPTY },
      ]);
      setOpen(true);
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const j = (await res.json().catch(() => null)) as {
            error?: { code: string; message: string };
          } | null;
          update(aid, (a) => ({
            ...a,
            pending: false,
            error: j?.error ?? { code: "internal", message: "Something went wrong. Try again." },
          }));
          return;
        }
        await readAskStream(res, (e) => {
          // "Renewal brief for <vendor>" asked without a scope: scope the Assistant to that contract (prototype).
          if (
            e.type === "route" &&
            e.route === "brief" &&
            e.contractId &&
            e.vendor &&
            !scopeRef.current
          )
            setScope({ contractId: e.contractId, vendor: e.vendor });
          update(aid, (a) => apply(a, e));
        });
        update(aid, (a) => ({ ...a, pending: false }));
      } catch {
        update(aid, (a) => ({
          ...a,
          pending: false,
          error: {
            code: "internal",
            message: "Could not reach Mohla. Check your connection and try again.",
          },
        }));
      }
    },
    [setScope],
  );

  /** Ask a question; a new scope starts a new conversation (prototype ask()). */
  const ask = useCallback(
    (question: string, next?: Scope | null) => {
      if (next !== undefined) {
        if ((scopeRef.current?.contractId ?? null) !== (next?.contractId ?? null)) setMsgs([]);
        setScope(next);
      }
      void send(question, "/api/ask", {
        question,
        contractId: scopeRef.current?.contractId ?? null,
      });
    },
    [send, setScope],
  );

  /** "Renewal brief" buttons: scope the Assistant to the contract and stream its brief. */
  const openBrief = useCallback(
    (s: Scope) => {
      if (scopeRef.current?.contractId !== s.contractId) setMsgs([]);
      setScope(s);
      void send(`Renewal brief for ${s.vendor}`, `/api/brief/${s.contractId}`, {});
    },
    [send, setScope],
  );

  const toggle = useCallback(() => setOpen((v) => !v), []);

  return {
    open,
    setOpen,
    toggle,
    scope,
    clearScope: () => {
      setScope(null);
      setMsgs([]);
    },
    clear: () => setMsgs([]),
    msgs,
    ask,
    openBrief,
  };
}

export type AssistantState = ReturnType<typeof useAssistant>;
