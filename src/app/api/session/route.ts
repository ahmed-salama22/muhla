import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

// GET /api/session → {org, user, role}
export async function GET() {
  return NextResponse.json(await getSession());
}
