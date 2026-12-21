import { SearchBox } from "@/components/search/SearchBox";
import { UploadButton } from "@/components/ToastButton";
import { getOrgId } from "@/lib/org";
import { firstName } from "@/lib/roles";
import { countContracts } from "@/lib/screens/portfolio";
import { COMPARE_CHIPS, SEARCH_CHIPS } from "@/lib/screens/search-config";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

// Quick Search home (01 §4.1, Simulated; prototype pHome). With no contracts it shows the first-day state.
export default async function HomePage() {
  const { user, role } = await getSession();
  const orgId = await getOrgId();
  const count = orgId ? await countContracts(orgId) : 0;
  if (!count)
    return (
      <div className="home">
        <div className="hw">
          <h1>Hello {firstName(user)}, let’s wake up your contracts</h1>
          <p className="hsub">
            Mohla reads every signed contract and answers in plain words, with the clause behind
            each answer. Bring contracts in from Signit, Google Drive, OneDrive or your computer to
            begin.
          </p>
          <UploadButton />
        </div>
      </div>
    );
  return (
    <div className="home">
      <div className="hw">
        <h1>Quick Search</h1>
        <SearchBox
          variant="home"
          initialMode="search"
          contractCount={count}
          chips={{ search: SEARCH_CHIPS[role], compare: COMPARE_CHIPS[role] }}
        />
      </div>
    </div>
  );
}
