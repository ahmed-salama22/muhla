// read.ocr (Sonnet): transcribe one page that has no usable text layer (05 §1).
import { z } from "zod";

export const PROMPT_VERSION = "read.ocr@2"; // @2: the page is sent as a 150 dpi image, not a PDF block;
export const TOOL_NAME = "page_text";

export const SYSTEM =
  "You transcribe contract pages exactly. Output the text of the page in reading order. Keep Arabic in " +
  "Arabic script and English in English. Keep clause numbers and headings on their own lines. Do not " +
  "summarize, translate, correct or add anything. Mark unreadable parts as [illegible].\n" +
  "When a page has English and Arabic side by side, write each clause's English text, then its Arabic text.\n" +
  "illegibleRatio is your estimate of the share of the page's text you could not read (0 to 1).";

export const OcrOutput = z.object({
  text: z.string(),
  language: z.enum(["ar", "en", "bilingual"]),
  illegibleRatio: z.number().min(0).max(1),
});
export type OcrOutput = z.infer<typeof OcrOutput>;

/** Output cap per page: a dense bilingual page is ~2,500 tokens. */
export const MAX_TOKENS = 4096;
