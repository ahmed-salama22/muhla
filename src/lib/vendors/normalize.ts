// vendors.name_norm (03-DATA-MODEL): lowercased, punctuation and legal suffixes stripped; used for matching.
const SUFFIXES =
  /\b(co|company|ltd|limited|llc|inc|corp|corporation|est|establishment|group|plc)\b/g;
const AR_PREFIXES = /^(شركة|مؤسسة|مجموعة)\s+/;

export function normalizeVendorName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(AR_PREFIXES, "")
    .replace(/[‐-―'’".,()&/\\-]/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}
