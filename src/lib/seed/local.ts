// Seed files from local disk: samples/out/ as written by `npm run samples` (CLI and tests only).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SeedFile } from "./build";

export const SAMPLES_OUT = join(process.cwd(), "samples", "out");

export function localPath(file: SeedFile): string {
  return file.key.includes("/seed/pending/")
    ? join(SAMPLES_OUT, "pending", file.fileName)
    : join(SAMPLES_OUT, file.fileName);
}

export async function readLocalFile(file: SeedFile): Promise<Uint8Array> {
  const path = localPath(file);
  if (!existsSync(path)) throw new Error(`${path} is missing. Run \`npm run samples\` first.`);
  return new Uint8Array(readFileSync(path));
}

/** A document's clause boxes from samples/out/, or null when the file is not there. */
export async function readLocalBoxes(file: SeedFile): Promise<Uint8Array | null> {
  const path = join(SAMPLES_OUT, file.fileName);
  return existsSync(path) ? new Uint8Array(readFileSync(path)) : null;
}
