"use client";

import type { ReactNode } from "react";
import { useShell } from "./shell/ShellContext";

// Port of the prototype's dhead(): header for drawers and modals, with a close button.
export function DrawerHead({ title, sub }: { title: ReactNode; sub?: ReactNode }) {
  const { closeAll } = useShell();
  return (
    <div className="dh">
      <div style={{ minWidth: 0 }}>
        <h2>{title}</h2>
        {sub ? (
          <div className="muted" style={{ marginTop: 2 }}>
            {sub}
          </div>
        ) : null}
      </div>
      <div className="sp" />
      <button className="ibtn" onClick={closeAll} aria-label="Close">
        <i className="fa-solid fa-xmark" />
      </button>
    </div>
  );
}
