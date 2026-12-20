// Clause boxes: where each clause sits on each page, recorded by the samples generator at render time
// (samples/out/<docSlug>.boxes.json) and stored on clauses.boxes by the seed. The viewer highlights a
// clause with these boxes in every language; it falls back to word positions only when there are none.
// Units are PDF points, origin at the top-left of the page (same as pages.words).
import { z } from "zod";

export const BoxSchema = z.object({
  page: z.number().int().min(1),
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
});
export type Box = z.infer<typeof BoxSchema>;

export const BoxesFileSchema = z.object({
  docSlug: z.string(),
  unit: z.literal("pt"),
  origin: z.literal("top-left"),
  clauses: z.array(
    z.object({
      /** clause_no: "12.2" or "Schedule 2, 3.4" */
      ref: z.string(),
      lang: z.enum(["en", "ar"]),
      boxes: z.array(BoxSchema).min(1),
    }),
  ),
});
export type BoxesFile = z.infer<typeof BoxesFileSchema>;

/** Parse a boxes file; null when it is missing or malformed (the viewer then uses word positions). */
export function parseBoxesFile(bytes: Uint8Array | string | null): BoxesFile | null {
  if (bytes == null) return null;
  try {
    const text = typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes);
    const parsed = BoxesFileSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Boxes of one clause in one language, from a parsed file. */
export function boxesFor(file: BoxesFile | null, ref: string, lang: "en" | "ar"): Box[] | null {
  return file?.clauses.find((c) => c.ref === ref && c.lang === lang)?.boxes ?? null;
}

/** File name of a document's boxes, in samples/out/ and in Storage next to the PDF. */
export const boxesFileName = (docSlug: string) => `${docSlug}.boxes.json`;
