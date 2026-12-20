"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PendingDoc } from "@/lib/documents/queries";
import { ConfirmModal } from "../ConfirmModal";
import { UploadModal } from "../upload/UploadModal";
import { useShell } from "../shell/ShellContext";
import { pagesLabel } from "./ContractsTable";

// Pending review (01 §4.3): documents whose status is needs_review or failed, with the reason and
// actions Open / Retry / Delete. Retry clears the document's outputs and runs the pipeline again in the
// upload modal (T7).
export function PendingTable({ items }: { items: PendingDoc[] }) {
  const router = useRouter();
  const shell = useShell();

  function remove(d: PendingDoc) {
    shell.openModal(
      <ConfirmModal
        title="Delete document"
        text={`Delete “${d.name}”? It is removed from Pending review.`}
        confirm="Delete document"
        onConfirm={async () => {
          const res = await fetch(`/api/documents/${d.id}`, { method: "DELETE" }).catch(() => null);
          if (!res?.ok) return shell.toast("Could not delete the document. Try again.");
          router.refresh();
          shell.toast("Document deleted");
        }}
      />,
    );
  }

  if (!items.length)
    return (
      <div className="card">
        <div className="empty">
          <div className="ic">
            <i className="fa-regular fa-circle-check" />
          </div>
          <h3>Nothing to review</h3>
          <p>Documents Mohla could not read with confidence, or could not file, wait here.</p>
        </div>
      </div>
    );

  return (
    <div className="twrap">
      <table className="wide">
        <thead>
          <tr>
            <th style={{ width: "40%" }}>Document</th>
            <th>Reason</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((d) => (
            <tr key={d.id} data-testid="pending-row">
              <td className="t1">
                <i className="fa-regular fa-file-lines muted" style={{ marginRight: 8 }} />
                {d.name}
                <span className="s2">
                  {pagesLabel(d.pages)} · added {d.uploaded}
                </span>
              </td>
              <td>
                <span className={`badge ${d.status === "failed" ? "b-err" : "b-warn"}`}>
                  {d.status === "failed" ? "Failed" : "Needs review"}
                  {d.reason ? `: ${d.reason}` : ""}
                </span>
              </td>
              <td className="num nowrap">
                <Link className="btn btn-sm btn-outline" href={`/documents/${d.id}`}>
                  Open
                </Link>{" "}
                <button className="btn btn-sm btn-outline" onClick={() => shell.openModal(<UploadModal retry={{ id: d.id, name: d.name }} />)}>
                  <i className="fa-solid fa-rotate-right" />
                  Retry
                </button>{" "}
                <button className="ibtn" aria-label="Delete" onClick={() => remove(d)}>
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
