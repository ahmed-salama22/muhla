// GET /api/contracts/:id — the contract for the viewer; DELETE — removes it with its documents (04-API).
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { requireOrg, routeId, guard } from "@/lib/api-route";
import { deleteContract, getContractDetail, isSeededContract } from "@/lib/contracts/detail";
import { getSession } from "@/lib/session";
import { removeFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

async function handleGET(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const { org: o } = await getSession();
  const detail = await getContractDetail(org.orgId, id.id, o.name);
  if (!detail) return apiError("not_found", "Contract not found");
  return NextResponse.json(detail);
}

async function handleDELETE(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  // Reviewers must not break the demo: seeded contracts are protected in production (local dev and e2e can delete).
  if (process.env.NODE_ENV === "production" && (await isSeededContract(org.orgId, id.id)))
    return apiError("conflict", "Sample contracts can't be deleted here. Use Reset demo data to restore the demo.");
  const files = await deleteContract(org.orgId, id.id);
  if (!files) return apiError("not_found", "Contract not found");
  await removeFiles(files);
  return NextResponse.json({ ok: true });
}

export const GET = guard(handleGET);
export const DELETE = guard(handleDELETE);
