"use client";

import { useState } from "react";
import { DrawerHead } from "./DrawerHead";
import { useShell } from "./shell/ShellContext";

// A confirm step for destructive actions (Delete asks to confirm, 01 §4.3).
export function ConfirmModal({
  title,
  text,
  confirm,
  onConfirm,
}: {
  title: string;
  text: string;
  confirm: string;
  onConfirm: () => Promise<void>;
}) {
  const shell = useShell();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <DrawerHead title={title} />
      <div className="db">
        <p>{text}</p>
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={shell.closeAll} disabled={busy}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
            shell.closeAll();
          }}
        >
          <i className="fa-regular fa-trash-can" />
          {confirm}
        </button>
      </div>
    </>
  );
}
