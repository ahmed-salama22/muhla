"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useShell } from "./shell/ShellContext";

// Empty-state action: reload the sample portfolio (POST /api/demo/reset {mode:'sample'}). Nothing to lose here, so no confirm.
export function ResetSampleButton() {
  const shell = useShell();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    const res = await fetch("/api/demo/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "sample" }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return shell.toast("Reset failed. Try again, or run npm run db:seed");
    router.refresh();
    shell.toast("Demo data reset to the sample portfolio");
  }

  return (
    <button className="btn btn-outline" onClick={run} disabled={busy}>
      <i className="fa-solid fa-rotate-left" />
      Reset demo data
    </button>
  );
}
