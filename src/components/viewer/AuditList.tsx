import type { ContractDetail } from "@/lib/contracts/detail";
import { auditLine } from "@/lib/contracts/audit";

// The contract's last audit entries, newest first (04: GET /api/contracts/:id returns the last 5).
// Shown under History in the viewer's Extracted tab; T10's event drawer reuses it.
export function AuditList({ entries }: { entries: ContractDetail["audit"] }) {
  return (
    <ul className="bl" data-testid="audit-list" style={{ padding: "8px 0 8px 18px" }}>
      {entries.map((e, i) => {
        const { when, who, what } = auditLine(e);
        return (
          <li key={i}>
            {what}
            <div className="muted sm">
              {when} · {who}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
