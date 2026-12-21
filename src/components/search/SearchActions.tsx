"use client";

import Link from "next/link";
import { useShell } from "@/components/shell/ShellContext";
import { SIMULATED } from "@/lib/simulated";

// Buttons on the Quick Search results page. Saving and exporting are Simulated (toast); the others navigate.
export function SaveSearchButton({ disabled }: { disabled?: boolean }) {
  const { toast } = useShell();
  return (
    <button
      className="btn btn-outline"
      disabled={disabled}
      style={disabled ? { opacity: 0.55 } : undefined}
      onClick={() => toast(SIMULATED)}
    >
      <i className="fa-regular fa-bookmark" />
      Save search
    </button>
  );
}

export function UnderstoodButtons({ q, mode }: { q: string; mode: "search" | "compare" }) {
  const { toast, ask } = useShell();
  return (
    <>
      {mode === "search" ? (
        <Link
          className="btn btn-sm btn-outline"
          href={`/search?mode=compare&q=${encodeURIComponent(q)}`}
        >
          <i className="fa-solid fa-table-columns" />
          Compare side by side
        </Link>
      ) : null}
      <button className="btn btn-sm btn-outline" onClick={() => ask(q)}>
        <i className="fa-solid fa-wand-magic-sparkles" />
        Ask the assistant
      </button>
      {mode === "compare" ? (
        <button className="btn btn-sm btn-outline" onClick={() => toast(SIMULATED)}>
          <i className="fa-solid fa-download" />
          Export CSV
        </button>
      ) : null}
    </>
  );
}
