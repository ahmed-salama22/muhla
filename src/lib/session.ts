import { cookies } from "next/headers";
import { DEMO_USERS, ORG_NAME, ROLE_COOKIE, parseRole, type DemoUser, type Role } from "./roles";

export interface Session {
  org: { name: string; slug: string };
  user: DemoUser;
  role: Role;
}

// Auth stub (02-ARCHITECTURE): one demo org, role from the cookie set by "View as".
export async function getSession(): Promise<Session> {
  const store = await cookies();
  const role = parseRole(store.get(ROLE_COOKIE)?.value);
  return {
    org: { name: ORG_NAME, slug: process.env.DEMO_ORG_SLUG ?? "al-mada" },
    user: DEMO_USERS[role],
    role,
  };
}
