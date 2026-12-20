// Read a PDF's text layer: page count, and per page the text plus word boxes for highlighting (T5).
// Word boxes are pdf.js text runs in PDF points, origin at the top-left of the page.
import { getDocumentProxy } from "unpdf";

export interface Word {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PdfPage {
  text: string;
  words: Word[];
}

interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export async function readTextLayer(
  bytes: Uint8Array,
): Promise<{ count: number; pages: PdfPage[] }> {
  // pdf.js detaches the buffer it is given; pass a copy so the caller can still upload the bytes.
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const pages: PdfPage[] = [];
  try {
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const height = page.getViewport({ scale: 1 }).height;
      const content = await page.getTextContent();
      let text = "";
      const words: Word[] = [];
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        const item = raw as TextItem;
        // Postgres text cannot hold NUL; some PDF fonts emit it (and other C0 controls) in the text layer.
        item.str = item.str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
        text += item.str + (item.hasEOL ? "\n" : "");
        if (!item.str.trim()) continue;
        const [, , , , x = 0, y = 0] = item.transform;
        words.push({
          t: item.str,
          x: r1(x),
          y: r1(height - y - item.height),
          w: r1(item.width),
          h: r1(item.height),
        });
      }
      pages.push({ text: text.trim(), words });
    }
    return { count: pdf.numPages, pages };
  } finally {
    await pdf.cleanup();
  }
}
