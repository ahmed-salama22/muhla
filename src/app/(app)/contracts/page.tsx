import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// Contracts. T1: header and first-day empty state from the prototype's pRepository.
export default function ContractsPage() {
  return (
    <>
      <PageHeader title="Contracts" />
      <EmptyState
        icon="fa-regular fa-folder-open"
        title="No contracts yet"
        text="Upload signed contracts, or connect Signit, Google Drive or OneDrive. Mohla reads each one and lists its dates, money and obligations."
        action={<UploadButton />}
      />
    </>
  );
}
