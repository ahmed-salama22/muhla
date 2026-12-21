import { IntegrationsView } from "@/components/screens/IntegrationsView";
import { getOrgId } from "@/lib/org";
import { loadIntegrations } from "@/lib/screens/org-screens";

export const dynamic = "force-dynamic";

// Integrations (01 §4.13, Simulated; prototype pIntegrations): the six cards, connected state from the database.
export default async function IntegrationsPage() {
  const orgId = await getOrgId();
  return <IntegrationsView items={await loadIntegrations(orgId)} />;
}
