// POST /api/uploads input and limits (01 §4.4: PDF, DOCX, JPG/PNG; 10 files per batch, 20 MB each).
import { z } from "zod";
import { MIME } from "./read";

export const MAX_FILES = 10;
export const MAX_BYTES = 20 * 1024 * 1024;
export const ACCEPTED: string[] = Object.values(MIME);
const EXT: Record<string, string> = { [MIME.pdf]: "pdf", [MIME.docx]: "docx", [MIME.jpeg]: "jpg", [MIME.png]: "png" };

export const UploadRequest = z.object({
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        mime: z.string().refine((m) => ACCEPTED.includes(m), "Only PDF, DOCX, JPG and PNG files"),
        size: z.number().int().positive().max(MAX_BYTES, "Each file can be up to 20 MB"),
      }),
    )
    .min(1)
    .max(MAX_FILES, `Up to ${MAX_FILES} files per upload`),
});

/** Display name: the file name without its extension. */
export const displayName = (fileName: string) => fileName.replace(/\.[A-Za-z0-9]{1,5}$/, "").trim() || fileName;

/** Storage key: ASCII only (Storage rejects keys like "Gulf Print Co. – …"), unique per document. */
export const uploadKey = (orgId: string, documentId: string, mime: string) => `${orgId}/uploads/${documentId}.${EXT[mime] ?? "bin"}`;
