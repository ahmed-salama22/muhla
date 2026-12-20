// POST /api/uploads {files:[{name, mime, size}]} → [{documentId, uploadUrl}] (04-API). Creates one
// `uploaded` document per file and a signed Storage URL the browser PUTs the file to; then the client
// calls POST /api/documents/:id/advance until the status is terminal.
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { requireOrg } from "@/lib/api-route";
import { getDb, schema } from "@/lib/db/client";
import { userIdForRole } from "@/lib/fields/actions";
import { UploadRequest, displayName, uploadKey } from "@/lib/ingest/uploads";
import type { AnyDb } from "@/lib/seed/run";
import { getSession } from "@/lib/session";
import { signedUploadUrl } from "@/lib/storage";

export async function POST(req: Request) {
  const body = UploadRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) {
    return apiError("invalid_input", body.error.issues[0]?.message ?? "Invalid upload", body.error.flatten().fieldErrors as Record<string, string[]>);
  }
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const db = getDb() as unknown as AnyDb;
  const { role } = await getSession();
  const uploadedBy = await userIdForRole(db, org.orgId, role);

  const out = [];
  for (const f of body.data.files) {
    const id = crypto.randomUUID();
    const filePath = uploadKey(org.orgId, id, f.mime);
    await db.insert(schema.documents).values({
      id,
      orgId: org.orgId,
      name: displayName(f.name),
      fileName: f.name,
      filePath,
      mime: f.mime,
      sizeBytes: f.size,
      status: "uploaded",
      uploadedBy,
    });
    out.push({ documentId: id, uploadUrl: await signedUploadUrl(filePath) });
  }
  return NextResponse.json(out);
}
