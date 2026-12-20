// Arabic text helpers for Read (05 §1): spotting presentation forms and visual (reversed) order in a PDF
// text layer, and the normalization every page gets.
// Pure functions, no I/O.

const ARABIC_BASE = /[ؠ-يٱ-ۓ]/;
const PRESENTATION = /[ﭐ-﷿ﹰ-﻿]/;
const ARABIC_ANY = /[؀-ۿﭐ-﷿ﹰ-﻿]/;

/** True for an Arabic letter in either its base form or a presentation form. */
export function isArabicLetter(ch: string): boolean {
  return ARABIC_BASE.test(ch) || (PRESENTATION.test(ch) && ch !== "﻿");
}

export function isPresentationForm(ch: string): boolean {
  return PRESENTATION.test(ch) && ch !== "﻿";
}

export function hasArabic(s: string): boolean {
  return ARABIC_ANY.test(s);
}

// Presentation Forms-B: letters with four forms are laid out isolated, final, initial, medial.
// Initial forms (only ever at the start of a word in reading order) and the final forms before them.
const INITIAL_FORMS = new Set(
  [
    0xfe8b, 0xfe91, 0xfe97, 0xfe9b, 0xfe9f, 0xfea3, 0xfea7, 0xfeb3, 0xfeb7, 0xfebb, 0xfebf, 0xfec3,
    0xfec7, 0xfecb, 0xfecf, 0xfed3, 0xfed7, 0xfedb, 0xfedf, 0xfee3, 0xfee7, 0xfeeb, 0xfef3,
  ].map((c) => String.fromCodePoint(c)),
);
const FINAL_FORMS = new Set(
  [
    // final forms of the four-form letters (initial − 1)
    ...[...INITIAL_FORMS].map((c) => c.codePointAt(0)! - 1),
    // final forms of the two-form letters: alef variants, teh marbuta, dal, thal, reh, zain, waw, alef maksura, lam-alef
    0xfe82, 0xfe84, 0xfe86, 0xfe88, 0xfe8e, 0xfe94, 0xfeaa, 0xfeac, 0xfeae, 0xfeb0, 0xfeee, 0xfef0,
    0xfef6, 0xfef8, 0xfefa, 0xfefc,
  ].map((c) => String.fromCodePoint(c)),
);

export interface ArabicStats {
  /** Arabic letters, base and presentation forms. */
  letters: number;
  /** Share of Arabic letters that are presentation forms (0–1). */
  presentationRatio: number;
  /** Share of Arabic words that look reversed (0–1); see `looksReversed`. */
  reversedRatio: number;
}

/**
 * A word looks reversed when it ends with an initial form or starts with a final form: in reading order an
 * initial form only opens a word and a final form only closes one. Words with no presentation forms say
 * nothing either way and are not counted.
 */
export function looksReversed(word: string): boolean {
  const letters = [...word].filter(isArabicLetter);
  if (letters.length < 2 || !letters.some(isPresentationForm)) return false;
  return INITIAL_FORMS.has(letters[letters.length - 1]!) || FINAL_FORMS.has(letters[0]!);
}

export function arabicStats(text: string): ArabicStats {
  let letters = 0;
  let forms = 0;
  for (const ch of text) {
    if (!isArabicLetter(ch)) continue;
    letters++;
    if (isPresentationForm(ch)) forms++;
  }
  const words = text.split(/[\s ]+/).filter((w) => [...w].some(isPresentationForm));
  const reversed = words.filter(looksReversed).length;
  return {
    letters,
    presentationRatio: letters ? forms / letters : 0,
    reversedRatio: words.length ? reversed / words.length : 0,
  };
}

// ---------- Normalization (05 §1) ----------

/** Stored text: NFKC (folds presentation forms), no tatweel, single spaces. Diacritics kept. */
export function normalizeStored(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/ـ/g, "")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/** Matching copy for search and quote checks: also no diacritics, ASCII digits, lower case. */
export function normalizeForMatch(text: string): string {
  return normalizeStored(text)
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase();
}
