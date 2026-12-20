"use client";

import { useState, type KeyboardEvent, type MouseEvent } from "react";
import type { ContractDetail, ViewerObligation } from "@/lib/contracts/detail";
import type { EditableRow, ViewerField, ViewerGroup } from "@/lib/contracts/viewer-fields";
import { TrustBadge } from "../TrustBadge";
import { AuditList } from "./AuditList";

export type FieldAction =
  | { kind: "verify"; field: ViewerField }
  | { kind: "edit"; field: ViewerField; values: { row: EditableRow; value: string }[] }
  | { kind: "resolve"; field: ViewerField; prevails: "ar" | "en" };

// The Extracted tab: the prototype's extracted() — groups, label, value, trust badge; clicking a field
// highlights its clause. Needs review → Mark verified / Edit value; Conflict → Resolve (01 §4.5).
// The last 5 audit entries show under History once there are any.
export function ExtractedPane({
  groups,
  obligations,
  audit,
  busy,
  onField,
  onClause,
  onAction,
}: {
  groups: ViewerGroup[];
  obligations: ViewerObligation[];
  audit: ContractDetail["audit"];
  busy: boolean;
  onField: (f: ViewerField) => void;
  onClause: (documentId: string | null, clauseIds: string[]) => void;
  onAction: (a: FieldAction) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <>
      {groups.map((g) => (
        <div key={g.title}>
          <div className="eg">{g.title}</div>
          {g.fields.map((f) =>
            editing === f.key ? (
              <EditForm
                key={f.key}
                field={f}
                busy={busy}
                onCancel={() => setEditing(null)}
                onSave={async (values) => {
                  if (await onAction({ kind: "edit", field: f, values })) setEditing(null);
                }}
              />
            ) : (
              <button
                key={f.key}
                className="ef"
                data-testid={`field-${f.key}`}
                title={f.quotes.length ? f.quotes.map((q) => `“${q}”`).join("\n") : undefined}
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
                          <Act
                            busy={busy}
                            onAct={() => void onAction({ kind: "verify", field: f })}
                          >
                            Mark verified
                          </Act>
                          {f.rows.some(editable) && (
                            <Act busy={busy} onAct={() => setEditing(f.key)}>
                              Edit value
                            </Act>
                          )}
                        </>
                      )}
                      {f.trust === "conflict" && f.conflictGroup && ownConflict(f) && (
                        <>
                          <Act
                            busy={busy}
                            onAct={() =>
                              void onAction({ kind: "resolve", field: f, prevails: "ar" })
                            }
                          >
                            Resolve: Arabic prevails
                          </Act>
                          <Act
                            busy={busy}
                            onAct={() =>
                              void onAction({ kind: "resolve", field: f, prevails: "en" })
                            }
                          >
                            Resolve: English prevails
                          </Act>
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
            ),
          )}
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
      {audit.length > 0 && (
        <>
          <div className="eg">History</div>
          <AuditList entries={audit} />
        </>
      )}
    </>
  );
}

/** Resolve sits on the field whose own values disagree (Notice period), not on values derived from it. */
const ownConflict = (f: ViewerField) =>
  f.rows.length > 1 && f.rows.every((r) => r.trust === "conflict");

const editable = (r: EditableRow) => r.type !== "json" && r.trust === "needs_review";

/** A link-styled action inside the field's button (the prototype's `span.lnk` inside `button.ef`). */
function Act({
  busy,
  onAct,
  children,
}: {
  busy: boolean;
  onAct: () => void;
  children: React.ReactNode;
}) {
  const run = (e: MouseEvent | KeyboardEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!busy) onAct();
  };
  return (
    <span
      className="lnk sm"
      role="button"
      tabIndex={0}
      aria-disabled={busy || undefined}
      onClick={run}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && run(e)}
    >
      {children}
    </span>
  );
}

/** Edit value: one input per row that needs review, typed by the field registry. */
function EditForm({
  field,
  busy,
  onCancel,
  onSave,
}: {
  field: ViewerField;
  busy: boolean;
  onCancel: () => void;
  onSave: (values: { row: EditableRow; value: string }[]) => Promise<void>;
}) {
  const rows = field.rows.filter(editable);
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(rows.map((r) => [r.id, r.input])),
  );
  return (
    <form
      className="ef"
      data-testid={`edit-${field.key}`}
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(rows.map((row) => ({ row, value: values[row.id] ?? "" })));
      }}
    >
      <span className="el">{field.label}</span>
      <span className="evv" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {rows.map((r) => (
          <label key={r.id} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {rows.length > 1 || r.label !== field.label ? (
              <span className="muted sm">{r.label}</span>
            ) : null}
            {r.type === "bool" ? (
              <select
                className="sel"
                aria-label={r.label}
                value={values[r.id]}
                onChange={(e) => setValues({ ...values, [r.id]: e.target.value })}
              >
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
            ) : (
              <input
                className="inp"
                style={{ height: 36, minHeight: 0, padding: "0 10px" }}
                aria-label={r.label}
                required
                type={r.type === "date" ? "date" : r.type === "num" ? "number" : "text"}
                step={r.type === "num" ? "any" : undefined}
                min={r.type === "num" ? 0 : undefined}
                value={values[r.id]}
                onChange={(e) => setValues({ ...values, [r.id]: e.target.value })}
              />
            )}
          </label>
        ))}
        <span className="muted sm">The value read from the contract is kept in the history.</span>
        <span style={{ display: "flex", gap: 8 }}>
          <button className="btn btn-sm btn-primary" type="submit" disabled={busy}>
            Save
          </button>
          <button className="btn btn-sm btn-outline" type="button" onClick={onCancel}>
            Cancel
          </button>
        </span>
      </span>
    </form>
  );
}
