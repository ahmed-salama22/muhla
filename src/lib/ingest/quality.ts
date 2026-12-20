// Per-page quality check on a PDF text layer (05 §1). A page that fails goes to Claude OCR.
// Chromium-made PDFs store Arabic in visual order with presentation forms; repairing that in code was tried
// and dropped (ligature glyphs come out reversed and can't be told apart without a dictionary; BUILD-LOG T6).
import { arabicStats } from "./arabic";

export const MIN_CHARS = 40;
export const MAX_PRESENTATION_RATIO = 0.05;
export const MAX_REVERSED_RATIO = 0.3;

export type QualityProblem = "scan" | "arabic_presentation_forms" | "arabic_reversed";

export interface PageQuality {
  chars: number;
  arabicLetters: number;
  arabicPresentationForms: number;
  reversedRatio: number;
  problems: QualityProblem[];
}

export function checkPage(text: string): PageQuality {
  const chars = text.replace(/\s/g, "").length;
  const s = arabicStats(text);
  const problems: QualityProblem[] = [];
  if (chars < MIN_CHARS) problems.push("scan");
  if (s.presentationRatio > MAX_PRESENTATION_RATIO) problems.push("arabic_presentation_forms");
  if (s.reversedRatio > MAX_REVERSED_RATIO) problems.push("arabic_reversed");
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    chars,
    arabicLetters: s.letters,
    arabicPresentationForms: r2(s.presentationRatio),
    reversedRatio: r2(s.reversedRatio),
    problems,
  };
}

/** True when the page needs Claude OCR. */
export const needsOcr = (q: PageQuality) => q.problems.length > 0;
