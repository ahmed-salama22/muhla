import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// AI reports. T1: header and first-day empty state from the prototype's pReports.
export default function ReportsPage() {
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
}
