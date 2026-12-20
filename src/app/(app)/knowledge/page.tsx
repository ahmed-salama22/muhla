import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { NOT_YET, ToastButton } from "@/components/ToastButton";

const TABS = [
  ["playbook", "Playbook"],
  ["laws", "Laws and regulations"],
  ["docs", "Company documents"],
] as const;
type Tab = (typeof TABS)[number][0];

// Knowledge base. The prototype has no empty state here; T1 shows its header, tabs and notices. Tables arrive in T11.
export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === raw) ? (raw as Tab) : "playbook";
  return (
    <>
      <PageHeader
        title="Knowledge base"
        sub="Context Mohla uses when it reads, compares and answers"
        right={
          <ToastButton className="btn btn-primary" message={NOT_YET}>
            <i className="fa-solid fa-arrow-up-from-bracket" />
            Upload document
          </ToastButton>
        }
      />
      <div className="tabs">
        {TABS.map(([k, l]) => (
          <Link
            key={k}
            className={`tab ${tab === k ? "on" : ""}`}
            href={k === "playbook" ? "/knowledge" : `/knowledge?tab=${k}`}
          >
            {l}
          </Link>
        ))}
      </div>
      {tab === "playbook" && (
        <div className="alert a-info">
          <i className="fa-solid fa-circle-info" />
          <span>
            Compare, reports and the new contract check flag values against these positions.
          </span>
        </div>
      )}
      {tab === "laws" && (
        <div className="alert a-warn">
          <i className="fa-solid fa-scale-balanced" />
          <span>
            Laws are reference context for flags and answers. Mohla shows what contracts say and
            what follows from them; it does not give legal advice. Keep these texts up to date.
          </span>
        </div>
      )}
    </>
  );
}
