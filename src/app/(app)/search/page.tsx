import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SaveSearchButton } from "@/components/search/SearchActions";
import { SearchBox } from "@/components/search/SearchBox";
import { CompareResults, SearchResults } from "@/components/search/SearchResults";
import { UploadButton } from "@/components/ToastButton";
import { getOrgId } from "@/lib/org";
import { COMPARE_CHIPS, RESULT_CHIPS, type SearchMode } from "@/lib/screens/search-config";
import { runCompare, runSearch } from "@/lib/screens/search";
import { getSession } from "@/lib/session";
import { countContracts } from "@/lib/screens/portfolio";

export const dynamic = "force-dynamic";

// Quick Search results (01 §4.1, Simulated; prototype pSearch). The query maps to the closest example query
// and its result set is read from the seeded database. No AI is called.
export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; mode?: string }>;
}) {
  const sp = await searchParams;
  const mode: SearchMode = sp.mode === "compare" ? "compare" : "search";
  const q = (sp.q ?? "").trim();
  const [{ role }, orgId] = await Promise.all([getSession(), getOrgId()]);
  const count = orgId ? await countContracts(orgId) : 0;
  const header = (hasResults: boolean) => (
    <PageHeader
      title="Quick Search"
      sub={
        mode === "compare"
          ? "Puts one term side by side across the contracts it applies to"
          : "Searches the meaning of every clause in every contract, not only the words"
      }
      right={<SaveSearchButton disabled={!hasResults} />}
    />
  );
  if (!orgId || !count)
    return (
      <>
        {header(false)}
        <EmptyState
          icon="fa-solid fa-magnifying-glass"
          title="Nothing to search yet"
          text="Upload signed contracts and Mohla reads every clause, so you can search by meaning."
          action={<UploadButton />}
        />
      </>
    );
  const box = (
    <SearchBox
      key={`${mode}:${q}`}
      variant="page"
      initialMode={mode}
      initialQ={q}
      contractCount={count}
      chips={{ search: RESULT_CHIPS, compare: COMPARE_CHIPS[role] }}
    />
  );
  if (!q)
    return (
      <>
        {header(false)}
        {box}
        <div className="card">
          <div className="empty" style={{ padding: 32 }}>
            <div className="ic">
              <i
                className={`fa-solid ${mode === "compare" ? "fa-table-columns" : "fa-magnifying-glass"}`}
              />
            </div>
            <h3>{mode === "compare" ? "Ask a comparison question" : "Search in your own words"}</h3>
            <p>
              {mode === "compare"
                ? "Mohla picks the terms, finds them in each contract, and marks values that break your playbook. Every cell links to its clause."
                : "Mohla matches clauses that mean what you asked, even when they use different wording. Every result opens at its clause."}
            </p>
          </div>
        </div>
      </>
    );
  const body =
    mode === "compare" ? (
      <CompareResults q={q} r={await runCompare(orgId, q)} />
    ) : (
      <SearchResults q={q} r={await runSearch(orgId, q)} />
    );
  return (
    <>
      {header(true)}
      {box}
      {body}
    </>
  );
}
