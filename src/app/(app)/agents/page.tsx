import { AgentsView } from "@/components/screens/AgentsView";
import { getToday } from "@/lib/dates/today";
import { getOrgId } from "@/lib/org";
import { loadAgents } from "@/lib/screens/org-screens";

export const dynamic = "force-dynamic";

// Agents (01 §4.11, Simulated; prototype pAgents): the seeded agents, read-only.
export default async function AgentsPage() {
  const orgId = await getOrgId();
  return <AgentsView agents={orgId ? await loadAgents(orgId, getToday()) : []} />;
}
