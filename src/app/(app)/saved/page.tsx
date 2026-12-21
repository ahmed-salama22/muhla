import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SavedTable } from "@/components/screens/SavedTable";
import { getOrgId } from "@/lib/org";
import { countContracts } from "@/lib/screens/portfolio";
import { SAVED_SEARCHES } from "@/lib/screens/saved";

export const dynamic = "force-dynamic";

// Saved searches (01 §4.2, Simulated; prototype pSaved): the prototype's two saved searches while the portfolio
// holds contracts, the empty state otherwise.
export default async function SavedPage() {
  const orgId = await getOrgId();
  const has = orgId ? (await countContracts(orgId)) > 0 : false;
  return (
    <>
      <PageHeader
        title="Saved searches"
        sub="Keep a search and run it again as new contracts arrive"
      />
      {has ? (
        <SavedTable items={SAVED_SEARCHES} />
      ) : (
        <EmptyState
          icon="fa-regular fa-bookmark"
          title="No saved searches yet"
          text="Run a search or a comparison, then choose Save search. It runs over every contract again, including the ones uploaded later."
          action={
            <Link className="btn btn-primary" href="/">
              <i className="fa-solid fa-magnifying-glass" />
              Go to Quick Search
            </Link>
          }
        />
      )}
    </>
  );
}
