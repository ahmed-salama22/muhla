"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MODES, type SearchMode } from "@/lib/screens/search-config";

// The mode switch, question box and suggestion chips, shared by the Quick Search home (variant "home") and the
// results page (variant "page"). Port of the prototype's pHome / pSearch header. Submitting goes to /search.
export function SearchBox({
  variant,
  initialMode,
  initialQ = "",
  contractCount,
  chips,
}: {
  variant: "home" | "page";
  initialMode: SearchMode;
  initialQ?: string;
  contractCount: number;
  chips: { search: string[]; compare: string[] };
}) {
  const router = useRouter();
  const [mode, setMode] = useState<SearchMode>(initialMode);
  const [q, setQ] = useState(initialQ);
  const cmp = mode === "compare";
  const go = (query: string, m: SearchMode = mode) => {
    const text = query.trim();
    if (!text) return;
    router.push(`/search?mode=${m}&q=${encodeURIComponent(text)}`);
  };
  const pick = (m: SearchMode) => {
    setMode(m);
    if (variant === "page") router.push(`/search?mode=${m}`);
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    go(q);
  };
  const placeholder = cmp
    ? "What do you want to compare across your portfolio contracts?"
    : `Search clauses across ${contractCount} contracts — try “termination without penalty”`;
  const list = cmp ? chips.compare : chips.search;
  const switcher = (
    <div className="modesw" style={variant === "page" ? { marginBottom: 14 } : undefined}>
      {MODES.map((m) => (
        <button
          key={m.key}
          type="button"
          className={mode === m.key ? "on" : ""}
          aria-pressed={mode === m.key}
          onClick={() => pick(m.key)}
        >
          <span className="mi">
            <i className={m.icon} />
          </span>
          <span className="mt">
            <b>{m.title}</b>
            <span>{m.sub}</span>
          </span>
          <span className="rd" />
        </button>
      ))}
    </div>
  );
  const form = (
    <form className="askhero" onSubmit={onSubmit} role="search">
      <i className={`fa-solid ${cmp ? "fa-table-columns" : "fa-magnifying-glass"} lead`} />
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        aria-label={
          cmp ? "Compare a term across your contracts" : "Search clauses across your contracts"
        }
      />
      <button className="btn btn-primary" type="submit">
        {cmp ? "Compare" : "Search"}
      </button>
    </form>
  );
  const chipRow = (
    <div className="chiprow">
      {list.map((x) => (
        <button
          key={x}
          type="button"
          className="qchip"
          onClick={() => {
            setQ(x);
            go(x);
          }}
        >
          {x}
        </button>
      ))}
    </div>
  );
  if (variant === "page")
    return (
      <div className="card">
        {switcher}
        {form}
        {chipRow}
      </div>
    );
  return (
    <>
      <p className="hsub">
        {cmp
          ? "Ask one question and Mohla builds a side-by-side table of the vendors it applies to."
          : "Mohla searches the meaning of every clause, not only the words you type."}
      </p>
      {switcher}
      {form}
      <div className="exl">{cmp ? "Suggested comparisons" : "Try one of these"}</div>
      {chipRow}
      <p className="hfoot">
        {cmp
          ? "Mohla picks the terms, finds them in each contract and flags values that break your playbook. Every cell links to its clause, and you can keep the table under Saved searches."
          : "Each result opens at the clause it came from, and you can keep a search under Saved searches."}
      </p>
    </>
  );
}
