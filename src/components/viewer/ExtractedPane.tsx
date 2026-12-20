"use client";

import type { ViewerObligation } from "@/lib/contracts/detail";
import type { ViewerField, ViewerGroup } from "@/lib/contracts/viewer-fields";
import { TrustBadge } from "../TrustBadge";

const T9 = "Available in the next build step (T9)";

// The Extracted tab: the prototype's extracted() — groups, label, value, trust badge; clicking a field
// highlights its clause. Verify / Edit / Resolve are shown but disabled until T9.
export function ExtractedPane({
  groups,
  obligations,
  onField,
  onClause,
}: {
  groups: ViewerGroup[];
  obligations: ViewerObligation[];
  onField: (f: ViewerField) => void;
  onClause: (documentId: string | null, clauseIds: string[]) => void;
}) {
  return (
    <>
      {groups.map((g) => (
        <div key={g.title}>
          <div className="eg">{g.title}</div>
          {g.fields.map((f) => (
            <button
              key={f.key}
              className="ef"
              data-testid={`field-${f.key}`}
              onClick={() => onField(f)}
            >
              <span className="el">{f.label}</span>
              <span className="evv">
                {f.value}
                {f.note ? <span className="muted sm"> {f.note}</span> : null}
                {f.trust ? (
                  <div
                    style={{
                      marginTop: 4,
                      display: "flex",
                      gap: 6,
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    <TrustBadge trust={f.trust} />
                    {f.trust === "needs_review" && (
                      <>
                        <span className="lnk sm" aria-disabled="true" title={T9}>
                          Mark verified
                        </span>
                        <span className="lnk sm" aria-disabled="true" title={T9}>
                          Edit value
                        </span>
                      </>
                    )}
                    {f.trust === "conflict" && f.key === "notice_days" && (
                      <>
                        <span className="lnk sm" aria-disabled="true" title={T9}>
                          Resolve: Arabic prevails
                        </span>
                        <span className="lnk sm" aria-disabled="true" title={T9}>
                          Resolve: English prevails
                        </span>
                      </>
                    )}
                  </div>
                ) : null}
                {f.reason && (f.trust === "needs_review" || f.trust === "conflict") ? (
                  <div className="muted sm" style={{ marginTop: 4 }}>
                    {f.reason}
                    {f.prevailing ? `. ${f.prevailing}.` : ""}
                  </div>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ))}
      <div className="eg">Obligations</div>
      {obligations.length ? (
        obligations.map((o) => (
          <button
            key={o.id}
            className="ef"
            onClick={() => onClause(o.documentId, o.clauseId ? [o.clauseId] : [])}
          >
            <span className="el">
              {o.direction === "ours" ? "Ours" : "Theirs"} · {o.due}
            </span>
            <span className="ev">{o.title}</span>
          </button>
        ))
      ) : (
        <p className="muted sm" style={{ padding: "8px 0" }}>
          None found.
        </p>
      )}
    </>
  );
}
