import Link from "next/link";
import { PageHeader } from "@/components/PageHeader";
import { KbToggle } from "@/components/screens/KbToggle";
import { ToastButton } from "@/components/ToastButton";
import { formatDate as fd } from "@/lib/format";
import { getOrgId } from "@/lib/org";
import { loadKbDocs, loadPlaybook } from "@/lib/screens/org-screens";
import { SIMULATED } from "@/lib/simulated";

const TABS = [
  ["playbook", "Playbook"],
  ["laws", "Laws and regulations"],
  ["docs", "Company documents"],
] as const;
type Tab = (typeof TABS)[number][0];

// Knowledge base (01 §4.12, Simulated; prototype pKb): playbook, laws and company documents from the seeded tables.
export const dynamic = "force-dynamic";

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === raw) ? (raw as Tab) : "playbook";
  const orgId = await getOrgId();
  const playbook = orgId && tab === "playbook" ? await loadPlaybook(orgId) : [];
  const laws = orgId && tab === "laws" ? await loadKbDocs(orgId, "law") : [];
  const docs = orgId && tab === "docs" ? await loadKbDocs(orgId, "company_doc") : [];
  return (
    <>
      <PageHeader
        title="Knowledge base"
        sub="Context Mohla uses when it reads, compares and answers"
        right={
          <ToastButton className="btn btn-primary" message={SIMULATED}>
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
      {tab === "playbook" && (
        <div className="twrap">
          <table>
            <thead>
              <tr>
                <th>Clause</th>
                <th>Preferred</th>
                <th>Fallback</th>
                <th>Not acceptable</th>
                <th>Applies to</th>
              </tr>
            </thead>
            <tbody>
              {playbook.map((p) => (
                <tr key={p.id}>
                  <td className="t1">{p.clause}</td>
                  <td>{p.preferred}</td>
                  <td>{p.fallback}</td>
                  <td>{p.notAcceptable}</td>
                  <td>{p.appliesTo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "laws" && (
        <div className="twrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: "44%" }}>Document</th>
                <th>Jurisdiction</th>
                <th>Area</th>
                <th>Added</th>
                <th>Used by AI</th>
              </tr>
            </thead>
            <tbody>
              {laws.map((l) => (
                <tr key={l.id}>
                  <td className="t1">{l.name}</td>
                  <td>{l.jurisdiction}</td>
                  <td>{l.area}</td>
                  <td>{fd(l.added)}</td>
                  <td>
                    <KbToggle on={l.usedByAi} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {tab === "docs" && (
        <div className="twrap">
          <table>
            <thead>
              <tr>
                <th style={{ width: "44%" }}>Document</th>
                <th>Area</th>
                <th>Added</th>
                <th>Used by AI</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td className="t1">
                    <i className="fa-regular fa-file-lines muted" style={{ marginRight: 8 }} />
                    {d.name}
                  </td>
                  <td>{d.area}</td>
                  <td>{fd(d.added)}</td>
                  <td>
                    <span className={`badge ${d.usedByAi ? "b-ok" : "b-gray"}`}>
                      {d.usedByAi ? "On" : "Off"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
