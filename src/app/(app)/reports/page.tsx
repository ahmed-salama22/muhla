import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ReportsView } from "@/components/screens/ReportsView";
import { UploadButton } from "@/components/ToastButton";
import { getToday } from "@/lib/dates/today";
import { getOrgId } from "@/lib/org";
import { loadReports } from "@/lib/screens/reports";

export const dynamic = "force-dynamic";

// AI reports (01 §4.10, Simulated; prototype pReports): r1-r4 computed from the seeded database.
export default async function ReportsPage() {
  const orgId = await getOrgId();
  const data = orgId ? await loadReports(orgId, getToday()) : null;
  if (!data || !data.contractCount || !data.reports.length)
    return (
      <>
        <PageHeader title="AI reports" />
        <EmptyState
          icon="fa-solid fa-chart-column"
          title="No data to report on yet"
          text="Ask questions about your contracts once they are uploaded, and get a dashboard you can export."
          action={<UploadButton />}
        />
      </>
    );
  return <ReportsView data={data} />;
}
