import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ObligationsView } from "@/components/screens/ObligationsView";
import { UploadButton } from "@/components/ToastButton";
import { getToday } from "@/lib/dates/today";
import { getOrgId } from "@/lib/org";
import { loadObligations } from "@/lib/screens/obligations";

export const dynamic = "force-dynamic";

// Obligations (01 §4.8, Simulated; prototype pObligations): read-only, from the seeded `obligations` table.
export default async function ObligationsPage() {
  const orgId = await getOrgId();
  const rows = orgId ? await loadObligations(orgId, getToday()) : [];
  if (!rows.length)
    return (
      <>
        <PageHeader title="Obligations" />
        <EmptyState
          icon="fa-solid fa-list-check"
          title="No obligations yet"
          text="Mohla lists what you and your vendors must do under each contract, with owners and due dates."
          action={<UploadButton />}
        />
      </>
    );
  return <ObligationsView rows={rows} today={getToday()} />;
}
