// GET /api/contracts/:id — the contract for the viewer; DELETE — removes it with its documents (04-API).
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-error";
import { requireOrg, routeId } from "@/lib/api-route";
import { deleteContract, getContractDetail } from "@/lib/contracts/detail";
import { getSession } from "@/lib/session";
import { removeFiles } from "@/lib/storage";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const { org: o } = await getSession();
  const detail = await getContractDetail(org.orgId, id.id, o.name);
  if (!detail) return apiError("not_found", "Contract not found");
  return NextResponse.json(detail);
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const id = await routeId(params);
  if ("error" in id) return id.error;
  const org = await requireOrg();
  if ("error" in org) return org.error;
  const files = await deleteContract(org.orgId, id.id);
  if (!files) return apiError("not_found", "Contract not found");
  await removeFiles(files);
  return NextResponse.json({ ok: true });
}
