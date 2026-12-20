import type { ReactNode } from "react";
import { Shell } from "@/components/shell/Shell";
import { getSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const { user, role, org } = await getSession();
  return (
    <Shell user={user} role={role} orgName={org.name}>
      {children}
    </Shell>
  );
}
