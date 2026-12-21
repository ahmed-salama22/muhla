"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { ContractRow } from "@/lib/contracts/list-filter";
import { ConfirmModal } from "../ConfirmModal";
import { NOT_YET } from "../ToastButton";
import { useShell } from "../shell/ShellContext";

// The row menu (01 §4.3): Open contract, Upload amendment, Download original, Delete (asks to confirm).
// Placed like the prototype's rowMenu(): under the button, right-aligned, inside the frame.
export function RowMenu({
  row,
  anchor,
  onClose,
}: {
  row: ContractRow;
  /** Where to open, relative to the frame (computed from the button on click). */
  anchor: { top: number; left: number };
  onClose: () => void;
}) {
  const router = useRouter();
  const shell = useShell();
  const ref = useRef<HTMLDivElement>(null);
  const master = row.docs[0];

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const onScroll = () => onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    document.getElementById("content")?.addEventListener("scroll", onScroll);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      document.getElementById("content")?.removeEventListener("scroll", onScroll);
    };
  }, [onClose]);

  async function download() {
    onClose();
    if (!master) return;
    const res = await fetch(`/api/documents/${master.id}`).catch(() => null);
    const body = res?.ok ? ((await res.json()) as { fileUrl: string | null }) : null;
    if (!body?.fileUrl) return shell.toast("Could not get the original file. Try again.");
    window.open(body.fileUrl, "_blank", "noopener");
  }

  function remove() {
    onClose();
    shell.openModal(
      <ConfirmModal
        title="Delete contract"
        text={`Delete “${row.vendorName} · ${row.title}” and its ${row.docs.length} ${row.docs.length === 1 ? "document" : "documents"}? Their dates, values and obligations are removed too. Reset demo data brings the sample back.`}
        confirm="Delete contract"
        onConfirm={async () => {
          const res = await fetch(`/api/contracts/${row.id}`, { method: "DELETE" }).catch(
            () => null,
          );
          if (res?.status === 409) return shell.toast("Use Reset demo data");
          if (!res?.ok) return shell.toast("Could not delete the contract. Try again.");
          router.refresh();
          shell.toast("Contract deleted");
        }}
      />,
    );
  }

  return (
    <div
      ref={ref}
      className="menu on"
      role="menu"
      aria-label="Contract actions"
      style={{ top: anchor.top, left: anchor.left }}
    >
      <button
        role="menuitem"
        onClick={() => {
          onClose();
          if (master) router.push(`/documents/${master.id}`);
        }}
      >
        <i className="fa-regular fa-file-lines" />
        Open contract
      </button>
      <button
        role="menuitem"
        onClick={() => {
          onClose();
          shell.toast(NOT_YET);
        }}
      >
        <i className="fa-solid fa-arrow-up-from-bracket" />
        Upload amendment
      </button>
      <button role="menuitem" onClick={download}>
        <i className="fa-solid fa-download" />
        Download original
      </button>
      <button role="menuitem" onClick={remove}>
        <i className="fa-regular fa-trash-can" />
        Delete
      </button>
    </div>
  );
}
