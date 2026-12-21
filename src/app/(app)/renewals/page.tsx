import { ResetSampleButton } from "@/components/ResetSampleButton";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { RenewalsView } from "@/components/renewals/RenewalsView";
import { UploadButton } from "@/components/ToastButton";
import { getToday } from "@/lib/dates/today";
import { getOrgId } from "@/lib/org";
import { loadRenewals } from "@/lib/renewals/queries";

export const dynamic = "force-dynamic";

// Renewals (01 §4.7, prototype pRenewals): every calculated date from the dates engine, with the
// summary card, legend, Calendar / Timeline, event drawer and reminder rules.
export default async function RenewalsPage() {
  const orgId = await getOrgId();
  const data = orgId ? await loadRenewals(orgId, getToday()) : null;
  if (!data || !data.events.length) {
    return (
      <>
        <PageHeader title="Renewals" />
        <EmptyState
          icon="fa-regular fa-calendar"
          title="No dates yet"
          text="Renewal, opt-out and expiry dates appear here once contracts are uploaded."
          action={
            <>
              <UploadButton />
              <ResetSampleButton />
            </>
          }
        />
      </>
    );
  }
  return <RenewalsView data={data} />;
}
