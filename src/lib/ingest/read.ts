// Read (05 §1): text per page. Code first (PDF text layer, .docx); Claude OCR only for the pages the quality
// check flags, one page per call, never the whole document.
import mammoth from "mammoth";
import { PDFDocument } from "pdf-lib";
import { AiOutputError, callStructured, type MessageParam } from "@/lib/ai/gateway";
import * as ocr from "@/lib/ai/prompts/ocr";
import type { PageWord } from "@/lib/db/schema";
import { readTextLayer } from "@/lib/pdf/text-layer";
import { normalizeStored } from "./arabic";
import { checkPage, needsOcr, type PageQuality } from "./quality";

export const MIME = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpeg: "image/jpeg",
  png: "image/png",
} as const;

/** OCR above this share of [illegible] → the document needs review ("Page N is hard to read"). */
export const MAX_ILLEGIBLE = 0.2;
/** One logical page per ~3,000 characters of a .docx. */
export const DOCX_PAGE_CHARS = 3000;

export interface ReadPage {
  pageNo: number;
  text: string;
  words: PageWord[] | null;
  source: "text_layer" | "claude_ocr" | "docx";
  quality: Partial<PageQuality> & { illegibleRatio?: number };
}

export interface ReadResult {
  pages: ReadPage[];
  /** Pages OCR could not read well enough (1-based). */
  hardPages: number[];
}

type OcrSource =
  | { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } }
  | { type: "image"; source: { type: "base64"; media_type: "image/jpeg" | "image/png"; data: string } };

async function ocrPage(orgId: string, block: OcrSource, pageNo: number): Promise<ocr.OcrOutput> {
  const messages: MessageParam[] = [
    { role: "user", content: [block, { type: "text", text: `Transcribe page ${pageNo} of this contract.` }] },
  ];
  try {
    return await callStructured("read.ocr", {
      orgId,
      promptVersion: ocr.PROMPT_VERSION,
      system: ocr.SYSTEM,
      messages,
      schema: ocr.OcrOutput,
      toolName: ocr.TOOL_NAME,
      toolDescription: "Return the exact text of the page.",
      maxTokens: ocr.MAX_TOKENS,
    });
  } catch (e) {
    // Bad output twice: keep going with an unreadable page; the document goes to review.
    if (e instanceof AiOutputError) return { text: "[illegible]", language: "en", illegibleRatio: 1 };
    throw e;
  }
}

/** Page `n` (1-based) of a PDF as its own one-page PDF, base64. */
export async function singlePagePdf(src: PDFDocument, n: number): Promise<string> {
  const out = await PDFDocument.create();
  const [page] = await out.copyPages(src, [n - 1]);
  out.addPage(page!);
  return Buffer.from(await out.save()).toString("base64");
}

async function readPdf(orgId: string, bytes: Uint8Array): Promise<ReadPage[]> {
  const layer = await readTextLayer(bytes);
  let src: PDFDocument | undefined;
  const pages: ReadPage[] = [];
  for (const [i, p] of layer.pages.entries()) {
    const pageNo = i + 1;
    const quality = checkPage(p.text);
    if (!needsOcr(quality)) {
      pages.push({ pageNo, text: normalizeStored(p.text), words: p.words, source: "text_layer", quality });
      continue;
    }
    src ??= await PDFDocument.load(bytes, { ignoreEncryption: true });
    const data = await singlePagePdf(src, pageNo);
    const out = await ocrPage(orgId, { type: "document", source: { type: "base64", media_type: "application/pdf", data } }, pageNo);
    pages.push({
      pageNo,
      text: normalizeStored(out.text),
      words: null,
      source: "claude_ocr",
      quality: { ...quality, illegibleRatio: out.illegibleRatio },
    });
  }
  return pages;
}

/** Split .docx text into logical pages of about DOCX_PAGE_CHARS, at paragraph breaks. */
export function docxPages(text: string): string[] {
  const paras = normalizeStored(text).split(/\n+/).filter(Boolean);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length + 1 > DOCX_PAGE_CHARS) {
      out.push(cur);
      cur = "";
    }
    cur = cur ? `${cur}\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}

export async function readDocument(orgId: string, bytes: Uint8Array, mime: string): Promise<ReadResult> {
  let pages: ReadPage[];
  if (mime === MIME.pdf) {
    pages = await readPdf(orgId, bytes);
  } else if (mime === MIME.docx) {
    const { value } = await mammoth.extractRawText({ buffer: Buffer.from(bytes) });
    pages = docxPages(value).map((text, i) => ({
      pageNo: i + 1,
      text,
      words: null,
      source: "docx" as const,
      quality: { chars: text.replace(/\s/g, "").length },
    }));
  } else if (mime === MIME.jpeg || mime === MIME.png) {
    const data = Buffer.from(bytes).toString("base64");
    const out = await ocrPage(orgId, { type: "image", source: { type: "base64", media_type: mime, data } }, 1);
    pages = [{ pageNo: 1, text: normalizeStored(out.text), words: null, source: "claude_ocr", quality: { illegibleRatio: out.illegibleRatio } }];
  } else {
    throw new Error(`Unsupported file type: ${mime}`);
  }
  const hardPages = pages.filter((p) => (p.quality.illegibleRatio ?? 0) > MAX_ILLEGIBLE).map((p) => p.pageNo);
  return { pages, hardPages };
}
