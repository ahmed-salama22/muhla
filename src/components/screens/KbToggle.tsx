"use client";

import { useShell } from "@/components/shell/ShellContext";
import { SIMULATED } from "@/lib/simulated";

// "Used by AI" switch on the Laws table (prototype lawToggle). Shows the stored state; changing it is Simulated.
export function KbToggle({ on }: { on: boolean }) {
  const { toast } = useShell();
  return (
    <label className={`tg ${on ? "on" : ""}`} onClick={() => toast(SIMULATED)}>
      <span className="tr" />
      {on ? "On" : "Off"}
    </label>
  );
}
