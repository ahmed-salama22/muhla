"use client";

import { useRouter } from "next/navigation";
import { useShell } from "@/components/shell/ShellContext";
import { formatDate as fd } from "@/lib/format";
import type { SavedSearch } from "@/lib/screens/saved";
import { SIMULATED } from "@/lib/simulated";

// Saved searches table (prototype pSaved). Run opens Quick Search; Delete is Simulated.
export function SavedTable({ items }: { items: SavedSearch[] }) {
  const router = useRouter();
  const { toast } = useShell();
  const run = (s: SavedSearch) =>
    router.push(`/search?mode=${s.kind}&q=${encodeURIComponent(s.q)}`);
  return (
    <div className="twrap">
      <table>
        <thead>
          <tr>
            <th style={{ width: "46%" }}>Search</th>
            <th className="num">Results last run</th>
            <th>Saved</th>
            <th>Last run</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id} className="clk" onClick={() => run(s)}>
              <td className="t1">
                {s.q}
                <span className="s2">
                  {s.kind === "compare" ? "Compare" : "Search"} · {s.concepts}
                </span>
              </td>
              <td className="num">
                {s.hits}
                <span className="s2">{s.kind === "compare" ? "contracts" : "passages"}</span>
              </td>
              <td className="nowrap">{fd(s.saved)}</td>
              <td className="nowrap">{s.last}</td>
              <td className="num nowrap">
                <button
                  className="btn btn-sm btn-outline"
                  onClick={(e) => {
                    e.stopPropagation();
                    run(s);
                  }}
                >
                  <i className="fa-solid fa-rotate-right" />
                  Run again
                </button>{" "}
                <button
                  className="ibtn"
                  aria-label="Delete saved search"
                  onClick={(e) => {
                    e.stopPropagation();
                    toast(SIMULATED);
                  }}
                >
                  <i className="fa-regular fa-trash-can" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
