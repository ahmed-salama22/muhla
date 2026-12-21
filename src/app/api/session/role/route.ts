import { guard } from "@/lib/api-route";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api-error";
import { DEMO_USERS, ROLES, ROLE_COOKIE } from "@/lib/roles";

const Body = z.object({ role: z.enum(ROLES) });

// POST /api/session/role {role} → sets the "View as" cookie, returns {user}.
async function handlePOST(request: Request) {
  const json: unknown = await request.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return apiError("invalid_input", "role must be legal, procurement or executive", {
      role: parsed.error.issues.map((i) => i.message),
    });
  }
  const { role } = parsed.data;
  const res = NextResponse.json({ user: DEMO_USERS[role] });
  res.cookies.set(ROLE_COOKIE, role, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 365,
  });
  return res;
}

export const POST = guard(handlePOST);
