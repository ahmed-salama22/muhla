import Link from "next/link";
import { AskButton } from "@/components/AskButton";
import { ContractsTable } from "@/components/contracts/ContractsTable";
import { PendingTable } from "@/components/contracts/PendingTable";
import { ResetSampleButton } from "@/components/ResetSampleButton";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";
import { listContracts } from "@/lib/contracts/list";
import { getToday } from "@/lib/dates/today";
import { listPending } from "@/lib/documents/queries";
import { getOrgId } from "@/lib/org";

export const dynamic = "force-dynamic";

// Contracts (01 §4.3, prototype pRepository): tabs All and Pending review.
export default async function ContractsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const orgId = await getOrgId();
  const [rows, pending] = orgId
    ? await Promise.all([listContracts(orgId, getToday()), listPending(orgId)])
    : [[], []];

  if (!rows.length && !pending.length) {
    return (
      <>
        <PageHeader title="Contracts" />
        <EmptyState
          icon="fa-regular fa-folder-open"
          title="No contracts yet"
          text="Upload signed contracts, or connect Signit, Google Drive or OneDrive. Mohla reads each one and lists its dates, money and obligations."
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

  const docs = rows.reduce((n, r) => n + r.docs.length, 0);
  const onPending = tab === "pending";
  return (
    <>
      <PageHeader
        title="Contracts"
        sub={`${rows.length} contracts · ${docs} documents`}
        right={
          <>
            <AskButton />
            <UploadButton />
          </>
        }
      />
      <div className="tabs" role="tablist">
        <Link className={`tab ${onPending ? "" : "on"}`} href="/contracts" role="tab">
          All
        </Link>
        <Link className={`tab ${onPending ? "on" : ""}`} href="/contracts?tab=pending" role="tab">
          Pending review
          {pending.length ? <span className="badge b-warn">{pending.length}</span> : null}
        </Link>
      </div>
      {onPending ? <PendingTable items={pending} /> : <ContractsTable rows={rows} />}
    </>
  );
}
