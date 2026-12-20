"use client";

import { useShell } from "./shell/ShellContext";

// The prototype's askBtn: opens the Assistant panel.
export function AskButton() {
  const { toggleAssistant } = useShell();
  return (
    <button className="btn btn-outline" onClick={toggleAssistant}>
      <i className="fa-solid fa-wand-magic-sparkles" />
      Ask
    </button>
  );
}
