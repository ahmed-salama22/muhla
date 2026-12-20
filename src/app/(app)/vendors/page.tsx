import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// Vendors. T1: header and first-day empty state from the prototype's pVendors.
export default function VendorsPage() {
  return (
    <>
      <PageHeader title="Vendors" />
      <EmptyState
        icon="fa-regular fa-building"
        title="No vendors yet"
        text="Vendors are created from the parties in your contracts, with their contacts and spend."
        action={<UploadButton />}
      />
    </>
  );
}
