import { notFound } from "next/navigation";
import { Viewer } from "@/components/viewer/Viewer";
import { IdSchema } from "@/lib/api-route";
import { getContractDetail } from "@/lib/contracts/detail";
import { getDocumentDetail } from "@/lib/documents/queries";
import { getOrgId } from "@/lib/org";
import { getSession } from "@/lib/session";
import { signedUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

// The viewer's own route, so citations can deep-link: /documents/<id>?clause=<clause id> (08 rule 5).
export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ clause?: string }>;
}) {
  const [{ id }, { clause }] = await Promise.all([params, searchParams]);
  if (!IdSchema.safeParse(id).success) notFound();
  const orgId = await getOrgId();
  if (!orgId) notFound();
  const { org } = await getSession();
  const doc = await getDocumentDetail(orgId, id, (p) => signedUrl(p));
  if (!doc) notFound();
  const contract = doc.document.contractId
    ? await getContractDetail(orgId, doc.document.contractId, org.name)
    : null;
  const highlight = clause && doc.clauses.some((c) => c.id === clause) ? [clause] : [];
  return (
    <Viewer contract={contract} initialDoc={doc} initialHighlight={highlight} orgName={org.name} />
  );
}
