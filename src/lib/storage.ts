// Supabase Storage for contract files. Server-side only: the secret key never reaches the browser.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | undefined;

function supabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (see .env.example).");
  }
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export function bucketName(): string {
  return process.env.SUPABASE_BUCKET || "contracts";
}

/** Create the private bucket if it does not exist yet. */
export async function ensureBucket(): Promise<void> {
  const sb = supabase();
  const { data } = await sb.storage.getBucket(bucketName());
  if (data) return;
  const { error } = await sb.storage.createBucket(bucketName(), { public: false });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Storage: could not create bucket "${bucketName()}": ${error.message}`);
  }
}

export async function putFile(key: string, bytes: Uint8Array, mime: string): Promise<void> {
  const { error } = await supabase()
    .storage.from(bucketName())
    .upload(key, bytes, { contentType: mime, upsert: true });
  if (error) throw new Error(`Storage: upload of ${key} failed: ${error.message}`);
}

export async function getFile(key: string): Promise<Uint8Array> {
  const { data, error } = await supabase().storage.from(bucketName()).download(key);
  if (error || !data)
    throw new Error(`Storage: ${key} not found${error ? `: ${error.message}` : ""}`);
  return new Uint8Array(await data.arrayBuffer());
}

/** A short-lived signed URL for reading a file in the browser (pdf.js, Download original). */
export async function signedUrl(key: string, seconds = 600): Promise<string | null> {
  const { data, error } = await supabase().storage.from(bucketName()).createSignedUrl(key, seconds);
  if (error || !data) return null;
  return data.signedUrl;
}

/**
 * Remove files of deleted documents. Seed sources (<org>/seed/…) are kept: "Reset demo data" reads
 * them back, so deleting a seeded contract must not break the next reset.
 */
export async function removeFiles(keys: string[]): Promise<void> {
  const own = keys.filter((k) => !k.includes("/seed/"));
  if (!own.length) return;
  const { error } = await supabase().storage.from(bucketName()).remove(own);
  if (error) console.error(`Storage: could not remove ${own.length} files: ${error.message}`);
}

/** A signed URL the browser can PUT one file to (uploads, T6). Valid for 2 hours (Supabase default). */
export async function signedUploadUrl(key: string): Promise<string> {
  const { data, error } = await supabase().storage.from(bucketName()).createSignedUploadUrl(key, { upsert: true });
  if (error || !data) throw new Error(`Storage: could not sign an upload for ${key}${error ? `: ${error.message}` : ""}`);
  return data.signedUrl;
}
