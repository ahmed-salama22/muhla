// Demo org and the three demo users (01-PRODUCT-SPEC §1, prototype/data.js `users`).
// Safe to import from client components: no server APIs here.
// The org and users move into the database in T2/T4; the names stay the same.

export const ORG_NAME = "Al-Mada Group";
export const ROLE_COOKIE = "mohla_role";

export const ROLES = ["legal", "procurement", "executive"] as const;
export type Role = (typeof ROLES)[number];
export const DEFAULT_ROLE: Role = "legal";

export interface DemoUser {
  role: Role;
  name: string;
  initials: string;
  /** Job title shown in the user block, e.g. "Legal counsel". */
  title: string;
  /** Short label for the View as menu, as the prototype controls showed it. */
  viewAs: string;
}

export const DEMO_USERS: Record<Role, DemoUser> = {
  legal: {
    role: "legal",
    name: "Reem Al-Harbi",
    initials: "RA",
    title: "Legal counsel",
    viewAs: "Legal (Reem)",
  },
  procurement: {
    role: "procurement",
    name: "Fahad Al-Qahtani",
    initials: "FQ",
    title: "Procurement manager",
    viewAs: "Procurement (Fahad)",
  },
  executive: {
    role: "executive",
    name: "Khalid Al-Saud",
    initials: "KS",
    title: "CFO",
    viewAs: "CFO (Khalid)",
  },
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Cookie value → role. Anything missing or unknown falls back to Legal, the prototype's starting user. */
export function parseRole(value: string | undefined | null): Role {
  return isRole(value) ? value : DEFAULT_ROLE;
}

export function firstName(user: DemoUser): string {
  return user.name.split(" ")[0] ?? user.name;
}
