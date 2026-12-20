import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// Renewals. T1: header and first-day empty state from the prototype's pRenewals.
export default function RenewalsPage() {
  return (
    <>
      <PageHeader title="Renewals" />
      <EmptyState
        icon="fa-regular fa-calendar"
        title="No dates yet"
        text="Renewal, opt-out and expiry dates appear here once contracts are uploaded."
        action={<UploadButton />}
      />
    </>
  );
}
