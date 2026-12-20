"use client";

import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { briefText } from "@/lib/ask/brief-text";
import type { Citation } from "@/lib/ask/cite-check";
import { useShell } from "../shell/ShellContext";
import type { Answer } from "./useAssistant";

// One assistant answer (prototype renderAsst / brief()): the renewal brief's sections with numbered
// citation chips that open their clause in the viewer, Send (Simulated) and Copy.

function Typing() {
  return (
    <div className="typing" data-testid="typing">
      <span />
      <span />
      <span />
    </div>
  );
}

/** Text with **bold** spans and [[n]] markers → nodes with <b> and citation chips. */
export function Rich({ text, citations }: { text: string; citations: Citation[] }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\s?\[\[\d+\]\])/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i): ReactNode => {
        const bold = /^\*\*([^*]+)\*\*$/.exec(p);
        if (bold) return <b key={i}>{bold[1]}</b>;
        const m = /^\s?\[\[(\d+)\]\]$/.exec(p);
        if (m) {
          const c = citations.find((x) => x.n === Number(m[1]));
          if (!c) return null;
          return (
            <span key={i}>
              {" "}
              <Link
                className="cite"
                href={`/documents/${c.documentId}?clause=${c.clauseId}`}
                title={c.label}
                data-testid="cite"
              >
                {c.n}
              </Link>
            </span>
          );
        }
        return p;
      })}
    </>
  );
}

export function AnswerView({ a }: { a: Answer }) {
  const shell = useShell();
  const b = a.brief;
  if (!b) {
    if (a.error) return <p data-testid="answer-error">{a.error.message}</p>;
    if (a.text == null) return <Typing />;
    return a.simulated ? (
      <p data-testid="answer-simulated">
        <b>{a.text}</b>: free questions are not answered in this demo. Ask for a renewal brief, for
        example “Renewal brief for Hayat Facilities”.
      </p>
    ) : (
      <p>
        <Rich text={a.text} citations={a.citations} />
      </p>
    );
  }
  const owner = b.owner;
  return (
    <div data-testid="brief">
      <h4>Renewal brief: {b.vendor}</h4>
      <p style={{ color: "var(--tx2)", fontSize: 12 }}>{b.sub}</p>
      {b.sections.map((s) => (
        <Fragment key={s.heading}>
          <h4>{s.heading}</h4>
          <ul>
            {s.lines.map((l, i) => (
              <li key={i}>
                <Rich text={l} citations={a.citations} />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
      <h4>Suggested ask</h4>
      <div data-testid="suggested-ask">
        {a.text != null ? (
          <p>
            <Rich text={a.text} citations={a.citations} />
          </p>
        ) : a.error ? (
          <p className="muted" data-testid="answer-error">
            <i
              className="fa-solid fa-triangle-exclamation"
              style={{ color: "var(--warn)", marginRight: 6 }}
            />
            {a.error.message}
          </p>
        ) : (
          <Typing />
        )}
      </div>
      {a.pending ? null : (
        <div className="tools">
          {owner ? (
            <button
              className="btn btn-sm btn-outline"
              onClick={() => shell.toast(`Brief sent to ${owner} in Slack`)}
            >
              Send to {owner.split(" ")[0]}
            </button>
          ) : null}
          <button
            className="btn btn-sm btn-flat"
            onClick={() => {
              const text = briefText(b, a.text);
              void navigator.clipboard
                ?.writeText(text)
                .then(() => shell.toast("Brief copied"))
                .catch(() => shell.toast("Could not copy: your browser blocked the clipboard"));
            }}
          >
            Copy
          </button>
        </div>
      )}
    </div>
  );
}
