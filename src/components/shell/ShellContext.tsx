"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";

// One host each for drawer, modal and toast lives in the shell (08-DESIGN rule 5).
// Pages and components open them through this hook.
export interface ShellApi {
  openDrawer: (content: ReactNode, opts?: { wide?: boolean }) => void;
  openModal: (content: ReactNode, opts?: { wide?: boolean }) => void;
  closeAll: () => void;
  toast: (text: string) => void;
  toggleAssistant: () => void;
  /** Open the Assistant and ask a question (null scope = all contracts; omitted = keep the current scope). */
  ask: (question: string, scope?: { contractId: string; vendor: string } | null) => void;
  /** "Renewal brief" buttons: open the Assistant on the contract and stream its brief. */
  openBrief: (contractId: string, vendor: string) => void;
}

export const ShellContext = createContext<ShellApi | null>(null);

export function useShell(): ShellApi {
  const api = useContext(ShellContext);
  if (!api) throw new Error("useShell must be used inside <Shell>");
  return api;
}
