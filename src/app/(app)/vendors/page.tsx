import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { VendorsView } from "@/components/screens/VendorsView";
import { UploadButton } from "@/components/ToastButton";
import { getOrgId } from "@/lib/org";
import { loadVendors } from "@/lib/screens/vendors";

export const dynamic = "force-dynamic";

// Vendors (01 §4.9, Simulated; prototype pVendors): read-only, from the seeded vendors and contracts.
export default async function VendorsPage() {
  const orgId = await getOrgId();
  const rows = orgId ? await loadVendors(orgId) : [];
  if (!rows.length)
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
  return (
    <VendorsView rows={rows} contractCount={rows.reduce((n, v) => n + v.contracts.length, 0)} />
  );
}
