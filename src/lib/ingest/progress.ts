// What the upload modal shows per file (01 §4.4): the step in progress and the result badge. Pure, shared by
// the modal and its tests.
import { ACCEPTED, MAX_BYTES } from "./uploads";

export const STEPS = ["Uploading", "Reading", "Classifying", "Extracting", "Checking", "Ready"] as const;
export type StepLabel = (typeof STEPS)[number];

/** The step that runs next for a document in this status. */
export function stepFor(status: string): StepLabel {
  switch (status) {
    case "uploaded":
    case "reading":
      return "Reading";
    case "classifying":
      return "Classifying";
    case "extracting":
      return "Extracting";
    case "checking":
      return "Checking";
    default:
      return "Ready";
  }
}

/** Progress bar width for a step (5% while uploading … 100% when done). */
export function stepWidth(step: StepLabel): number {
  return [5, 25, 45, 65, 85, 100][STEPS.indexOf(step)]!;
}

export interface FinalStep {
  status: string;
  reason?: string | null;
  valuesFound?: number;
  groupedWith?: string | null;
}

export interface Badge {
  text: string;
  cls: "b-pri" | "b-warn" | "b-err";
}

export function resultBadge(r: FinalStep): Badge {
  if (r.status === "failed") return { text: `Failed: ${r.reason ?? "Mohla couldn't read this file"}`, cls: "b-err" };
  if (r.status === "needs_review") return { text: `Needs review: ${r.reason ?? "check the values"}`, cls: "b-warn" };
  if (r.groupedWith) return { text: `Ready: grouped with ${r.groupedWith}`, cls: "b-pri" };
  const n = r.valuesFound ?? 0;
  return { text: `Ready: ${n} ${n === 1 ? "value" : "values"} found`, cls: "b-pri" };
}

const BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** The file's type, from the browser or else its extension; null when Mohla can't read it. */
export function fileMime(name: string, type: string): string | null {
  if (ACCEPTED.includes(type)) return type;
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return (ext && BY_EXT[ext]) || null;
}

/** Why a file is refused before upload, or null. */
export function refuse(f: { name: string; type: string; size: number }): string | null {
  if (!fileMime(f.name, f.type)) return "only PDF, Word and JPG/PNG scans";
  if (f.size > MAX_BYTES) return "file is larger than 20 MB";
  if (f.size === 0) return "file is empty";
  return null;
}

export const TERMINAL = ["ready", "needs_review", "failed"];
