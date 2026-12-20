// Display labels shared by the Contracts table and the viewer (prototype wording).

export const DOC_KIND_LABEL: Record<string, string> = {
  master: "Master",
  amendment: "Amendment",
  sow: "SOW",
  order_form: "Order form",
  annex: "Annex",
  schedule: "Schedule",
  guarantee: "Guarantee",
  nda: "NDA",
  policy: "Policy",
  other: "Other",
};

export const SOURCE_LABEL: Record<string, string> = {
  signit: "Signit",
  upload: "Upload (PDF)",
  scan: "Upload (scan)",
  drive: "Google Drive",
  onedrive: "OneDrive",
  seed: "Upload",
};

export const docKindLabel = (kind: string | null) => (kind ? (DOC_KIND_LABEL[kind] ?? kind) : "—");
export const sourceLabel = (source: string | null) =>
  source ? (SOURCE_LABEL[source] ?? source) : "Upload";

export type Trust =
  "verified" | "ai_read" | "needs_review" | "conflict" | "calculated" | "not_found";

/** Trust badges: label and class, as the prototype's TB (plus Calculated from 01 §4.5). */
export const TRUST_BADGE: Record<Trust, { label: string; cls: string }> = {
  verified: { label: "Verified", cls: "b-ok" },
  ai_read: { label: "AI read", cls: "b-pri" },
  needs_review: { label: "Needs review", cls: "b-warn" },
  conflict: { label: "Conflict", cls: "b-err" },
  calculated: { label: "Calculated", cls: "b-gray" },
  not_found: { label: "Not found", cls: "b-gray" },
};
