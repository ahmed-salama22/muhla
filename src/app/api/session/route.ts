import { guard } from "@/lib/api-route";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

// GET /api/session → {org, user, role}
async function handleGET() {
  return NextResponse.json(await getSession());
}

export const GET = guard(handleGET);
