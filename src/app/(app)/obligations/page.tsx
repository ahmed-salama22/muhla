import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// Obligations. T1: header and first-day empty state from the prototype's pObligations.
export default function ObligationsPage() {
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
}
