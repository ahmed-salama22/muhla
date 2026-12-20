// Which rectangles to paint for a clause on a PDF page. Clause boxes (recorded at render time) are used
// for every language; word positions from the text layer are only a fallback for clauses with no boxes.
// The fallback finds the clause's text in the page's words (ignoring spaces) and joins the matched
// words into one rectangle per line. It works for English; Arabic runs come back from the text layer
// in visual order, so an Arabic clause without boxes may not be found (then nothing is painted).
import type { Box } from "./boxes";
import type { Word } from "./text-layer";

export interface HighlightClause {
  text: string;
  pageFrom: number | null;
  boxes: Box[] | null;
}

const flat = (s: string) => s.normalize("NFKC").replace(/[\s­-]/g, "");

/** Boxes from word positions: one rectangle per line covering the words that spell the clause. */
export function boxesFromWords(words: Word[], text: string, page: number): Box[] {
  const target = flat(text);
  if (target.length < 8) return [];
  // Concatenate the words without spaces, remembering which word each character belongs to.
  let joined = "";
  const owner: number[] = [];
  words.forEach((w, i) => {
    const t = flat(w.t);
    joined += t;
    for (let k = 0; k < t.length; k++) owner.push(i);
  });
  // Match a prefix (the text layer may split or hyphenate the tail differently), then extend.
  const probe = target.slice(0, 40);
  const at = joined.indexOf(probe);
  if (at < 0) return [];
  const endChar = Math.min(at + target.length, joined.length) - 1;
  const first = owner[at]!;
  const last = owner[endChar]!;
  const lines = new Map<number, Box>();
  for (let i = first; i <= last; i++) {
    const w = words[i]!;
    const key = Math.round(w.y);
    const cur = lines.get(key);
    if (!cur) lines.set(key, { page, x: w.x, y: w.y, w: w.w, h: w.h });
    else {
      const x2 = Math.max(cur.x + cur.w, w.x + w.w);
      const y2 = Math.max(cur.y + cur.h, w.y + w.h);
      cur.x = Math.min(cur.x, w.x);
      cur.y = Math.min(cur.y, w.y);
      cur.w = x2 - cur.x;
      cur.h = y2 - cur.y;
    }
  }
  return [...lines.values()];
}

/** The rectangles for a clause: its recorded boxes, or else boxes from the words of its page. */
export function clauseBoxes(
  clause: HighlightClause,
  wordsOfPage: (page: number) => Word[] | null,
): { boxes: Box[]; from: "boxes" | "words" | "none" } {
  if (clause.boxes?.length) return { boxes: clause.boxes, from: "boxes" };
  const page = clause.pageFrom;
  const words = page ? wordsOfPage(page) : null;
  if (!page || !words?.length) return { boxes: [], from: "none" };
  const boxes = boxesFromWords(words, clause.text, page);
  return { boxes, from: boxes.length ? "words" : "none" };
}
