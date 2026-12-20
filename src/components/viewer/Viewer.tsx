"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { ContractDetail } from "@/lib/contracts/detail";
import type { ViewerField } from "@/lib/contracts/viewer-fields";
import type { DocumentDetail } from "@/lib/documents/queries";
import type { Word } from "@/lib/pdf/text-layer";
import { pagesLabel } from "../contracts/ContractsTable";
import { SIMULATED_ANSWER } from "@/lib/ask/route";
import { useShell } from "../shell/ShellContext";
import { ExtractedPane, type FieldAction } from "./ExtractedPane";
import { runFieldAction } from "./field-actions";
import { PdfPages } from "./PdfPages";
import { TextPanel } from "./TextPanel";

const ASK_CHIPS = [
  "Renewal brief for this contract",
  "What are the termination rights?",
  "What obligations are due?",
];

// The document viewer (01 §4.5; prototype openDoc / renderViewer): a full-screen overlay with the
// document on the left (pdf.js pages, or the page image plus a text panel for scans) and the
// Extracted / Ask tabs on the right. Route: /documents/[id]?clause=<id>.
export function Viewer({
  contract: initialContract,
  initialDoc,
  initialHighlight,
  orgName,
}: {
  contract: ContractDetail | null;
  initialDoc: DocumentDetail;
  initialHighlight: string[];
  orgName: string;
}) {
  const router = useRouter();
  const shell = useShell();
  const [doc, setDoc] = useState(initialDoc);
  const [highlight, setHighlight] = useState<string[]>(initialHighlight);
  const [tab, setTab] = useState<"extracted" | "ask">("extracted");
  const [loading, setLoading] = useState(false);
  const [contract, setContract] = useState(initialContract);
  const [busy, setBusy] = useState(false);

  // Verify / edit / resolve, then reload the contract so values, badges and the opt-out date update.
  async function onAction(a: FieldAction): Promise<boolean> {
    if (!contract || busy) return false;
    setBusy(true);
    const r = await runFieldAction(a, contract.groups);
    const res = await fetch(`/api/contracts/${contract.contract.id}`).catch(() => null);
    if (res?.ok) setContract((await res.json()) as ContractDetail);
    setBusy(false);
    shell.toast(r.toast);
    return r.ok;
  }

  const d = doc.document;
  const vendor = contract?.vendor.name ?? "Pending review";
  const pageWords = useMemo(
    () => new Map<number, Word[] | null>(doc.pages.map((p) => [p.pageNo, p.words])),
    [doc.pages],
  );

  async function openDocument(id: string, hl: string[] = []) {
    if (id === d.id) {
      setHighlight(hl);
      return;
    }
    setLoading(true);
    const res = await fetch(`/api/documents/${id}`).catch(() => null);
    setLoading(false);
    if (!res?.ok) return shell.toast("Could not open that document. Try again.");
    setDoc((await res.json()) as DocumentDetail);
    setHighlight(hl);
    window.history.replaceState(null, "", `/documents/${id}${hl[0] ? `?clause=${hl[0]}` : ""}`);
  }

  function onClause(documentId: string | null, clauseIds: string[]) {
    if (!clauseIds.length || !documentId) {
      shell.toast("No clause to show: Mohla found no such clause in this contract");
      return;
    }
    void openDocument(documentId, clauseIds);
  }

  const onField = (f: ViewerField) => onClause(f.documentId, f.clauseIds);

  function back() {
    if (window.history.length > 1) router.back();
    else router.push("/contracts");
  }

  // Prototype 'brief': close the viewer, then the Assistant streams the brief for this contract.
  function brief() {
    if (!contract) return;
    back();
    shell.openBrief(contract.contract.id, contract.vendor.name);
  }

  const isPdf = d.mime === "application/pdf" && !!doc.fileUrl;
  const meta = `${orgName} and ${vendor} · ${d.date}`;

  return (
    <div className="viewer on" id="viewer" data-testid="viewer">
      <div className="vh">
        <button className="btn btn-sm btn-flat" onClick={back}>
          <i className="fa-solid fa-arrow-left" />
          Back
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>
            {vendor} · {d.name}
          </b>
          <div className="muted sm">
            {d.kind} · {d.date} · {pagesLabel(d.pages)} · source{" "}
            {contract?.contract.source ?? "Upload"}
          </div>
        </div>
        {contract && contract.documents.length > 0 && (
          <select
            className="sel"
            aria-label="Document in this contract"
            value={d.id}
            onChange={(e) => void openDocument(e.target.value)}
          >
            {contract.documents.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        {contract && (
          <button className="btn btn-sm btn-poutline" onClick={brief}>
            <i className="fa-solid fa-wand-magic-sparkles" />
            Renewal brief
          </button>
        )}
      </div>
      <div className="vb">
        <div className={`vdoc ${d.isScan ? "scan" : ""}`} data-loading={loading || undefined}>
          {isPdf && (
            <PdfPages
              key={d.id}
              url={doc.fileUrl!}
              pageCount={d.pages ?? doc.pages.length}
              width={d.isScan ? 440 : 720}
              clauses={doc.clauses}
              pageWords={pageWords}
              highlight={highlight}
            />
          )}
          {(d.isScan || !isPdf) && (
            <TextPanel title={d.name} meta={meta} clauses={doc.clauses} highlight={highlight} />
          )}
        </div>
        <div className="vside">
          <div className="tabs">
            <button
              className={`tab ${tab === "extracted" ? "on" : ""}`}
              onClick={() => setTab("extracted")}
            >
              Extracted
            </button>
            <button className={`tab ${tab === "ask" ? "on" : ""}`} onClick={() => setTab("ask")}>
              Ask this contract
            </button>
          </div>
          {tab === "extracted" ? (
            <div className="vpane">
              {contract ? (
                <ExtractedPane
                  groups={contract.groups}
                  obligations={contract.obligations}
                  audit={contract.audit}
                  busy={busy}
                  onField={onField}
                  onClause={onClause}
                  onAction={onAction}
                />
              ) : (
                <p className="muted">
                  {d.statusReason ? `${d.statusReason}. ` : ""}This document is not filed under a
                  contract yet, so no values are shown.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="vpane" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                <p className="muted">
                  Ask anything about this contract and its {contract?.documents.length ?? 1}{" "}
                  documents.
                </p>
                <div className="sugs">
                  {ASK_CHIPS.map((x) => (
                    <button
                      key={x}
                      className="sug"
                      onClick={() => (x === ASK_CHIPS[0] ? brief() : shell.toast(SIMULATED_ANSWER))}
                    >
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              <form
                className="af"
                onSubmit={(e) => {
                  e.preventDefault();
                  shell.toast(SIMULATED_ANSWER);
                }}
              >
                <div className="abox">
                  <textarea
                    placeholder="Ask about this contract"
                    aria-label="Ask about this contract"
                  />
                  <button className="btn btn-primary btn-sm" type="submit" aria-label="Send">
                    <i className="fa-solid fa-arrow-up" />
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
