// GET /api/documents/:id — document + pages (text, words) + clauses (with boxes) + a short-lived signed
// file URL; DELETE — removes the document and takes back what it changed in its family (04-API).
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { requireOrg, routeId, guard } from "@/lib/api-route";
import { getDb } from "@/lib/db/client";
import { getDocumentDetail } from "@/lib/documents/queries";
import { removeDocument } from "@/lib/ingest/undo";
import type { AnyDb } from "@/lib/seed/run";
import { removeFiles, signedUrl } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

async function handleGET(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const doc = await getDocumentDetail(org.orgId, id.id, (p) => signedUrl(p));
  if (!doc) return apiError("not_found", "Document not found");
  return NextResponse.json(doc);
}

async function handleDELETE(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const path = await removeDocument(getDb() as unknown as AnyDb, org.orgId, id.id);
  if (!path) return apiError("not_found", "Document not found");
  await removeFiles([path]);
  return NextResponse.json({ ok: true });
}

export const GET = guard(handleGET);
export const DELETE = guard(handleDELETE);
