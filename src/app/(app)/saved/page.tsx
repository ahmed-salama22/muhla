import Link from "next/link";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";

// Saved searches. T1: header and empty state from the prototype's pSaved.
export default function SavedPage() {
  return (
    <>
      <PageHeader
        title="Saved searches"
        sub="Keep a search and run it again as new contracts arrive"
      />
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
    </>
  );
}
