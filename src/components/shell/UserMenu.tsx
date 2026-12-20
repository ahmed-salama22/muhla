"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEMO_USERS, ROLES, type Role } from "@/lib/roles";
import { useShell } from "./ShellContext";
import { DrawerHead } from "../DrawerHead";

// The user menu replaces the prototype controls panel (01 §3): View as + Reset demo data.
export function UserMenu({ role, onClose }: { role: Role; onClose: () => void }) {
  const router = useRouter();
  const shell = useShell();

  async function viewAs(next: Role) {
    onClose();
    if (next === role) return;
    const res = await fetch("/api/session/role", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: next }),
    });
    if (!res.ok) {
      shell.toast("Could not switch the user. Try again.");
      return;
    }
    // Every role lands on Quick Search (01 §1), as the prototype's role switch did.
    router.push("/");
    router.refresh();
  }

  function reset() {
    onClose();
    shell.openModal(<ResetDemoModal />);
  }

  return (
    <div className="menu user on" role="menu" aria-label="User menu">
      <div className="pc-l">View as</div>
      {ROLES.map((r) => (
        <button
          key={r}
          role="menuitemradio"
          aria-checked={r === role}
          className={r === role ? "on" : ""}
          onClick={() => viewAs(r)}
        >
          <i className="fa-regular fa-user" />
          {DEMO_USERS[r].title} · {DEMO_USERS[r].name}
          {r === role && <i className="fa-solid fa-check ck" />}
        </button>
      ))}
      <div className="mdiv" />
      <button role="menuitem" onClick={reset}>
        <i className="fa-solid fa-rotate-left" />
        Reset demo data
      </button>
    </div>
  );
}

// "Re-runs the seed; confirms first" (01 §3). Calls POST /api/demo/reset {mode} (T4).
function ResetDemoModal() {
  const shell = useShell();
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(mode: "sample" | "empty") {
    setBusy(true);
    const res = await fetch("/api/demo/reset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode }),
    }).catch(() => null);
    setBusy(false);
    shell.closeAll();
    if (!res || !res.ok) {
      shell.toast("Reset failed. Try again, or run npm run db:seed");
      return;
    }
    router.refresh();
    shell.toast(mode === "empty" ? "Demo data cleared" : "Demo data reset to the sample portfolio");
  }

  return (
    <>
      <DrawerHead title="Reset demo data" sub="Replaces everything in the demo organization" />
      <div className="db">
        <p>
          Choose what to start from. Uploaded contracts, edits, verified values and saved searches
          are removed. This cannot be undone.
        </p>
      </div>
      <div className="df">
        <button className="btn btn-outline" onClick={shell.closeAll} disabled={busy}>
          Cancel
        </button>
        <button className="btn btn-outline" onClick={() => run("empty")} disabled={busy}>
          Start empty
        </button>
        <button className="btn btn-primary" onClick={() => run("sample")} disabled={busy}>
          <i className="fa-solid fa-rotate-left" />
          Reset to sample portfolio
        </button>
      </div>
    </>
  );
}
