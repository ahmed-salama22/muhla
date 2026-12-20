import { TRUST_BADGE, type Trust } from "@/lib/contracts/labels";

// Port of the prototype's tbadge(t).
export function TrustBadge({ trust }: { trust: Trust }) {
  const b = TRUST_BADGE[trust];
  return <span className={`badge ${b.cls}`}>{b.label}</span>;
}
