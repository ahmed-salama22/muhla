import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { UploadButton } from "@/components/ToastButton";

// Quick Search results. T1: header and first-day empty state from the prototype's pSearch.
export default function SearchPage() {
  return (
    <>
      <PageHeader
        title="Quick Search"
        sub="Searches the meaning of every clause in every contract, not only the words"
        right={
          <button className="btn btn-outline" disabled style={{ opacity: 0.55 }}>
            <i className="fa-regular fa-bookmark" />
            Save search
          </button>
        }
      />
      <EmptyState
        icon="fa-solid fa-magnifying-glass"
        title="Nothing to search yet"
        text="Upload signed contracts and Mohla reads every clause, so you can search by meaning."
        action={<UploadButton />}
      />
    </>
  );
}
