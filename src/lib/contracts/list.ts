// Rows for the Contracts table (01 §4.3, prototype pRepository): one query over v_contract_terms plus the
// primary contact, the family's documents and the conflict values; badges and order are plain code.
import { sql } from "drizzle-orm";
import { getDb } from "../db/client";
import { formatDate, formatMoney } from "../format";
import { docKindLabel, sourceLabel } from "./labels";
import { filterRows, sortRows, type ContractFilters, type ContractRow } from "./list-filter";
import { keyDate, statusBadge } from "./status";

export type { ContractDocRow, ContractFilters, ContractRow } from "./list-filter";

interface Raw {
  contract_id: string;
  vendor_name: string | null;
  title: string;
  type: string;
  department: string | null;
  owner_name: string | null;
  source: string;
  end_date: string | null;
  auto_renew: boolean | null;
  renewal_term_months: string | null;
  notice_days: string | null;
  annual_value: string | null;
  total_value: string | null;
  break_option_to: string | null;
  guarantee_expiry: string | null;
  has_conflict: boolean | null;
  scan_needs_review: boolean;
  conflict: { ar: number; en: number } | null;
  contact: { name: string; email: string | null } | null;
  docs: {
    id: string;
    name: string;
    kind: string | null;
    date: string | null;
    pages: number | null;
  }[];
}

async function rawRows(orgId: string): Promise<Raw[]> {
  const res = await getDb().execute(sql`
    select t.contract_id, t.vendor_name, t.title, t.type, t.department, t.owner_name, c.source,
           t.end_date, t.auto_renew, t.renewal_term_months, t.notice_days, t.annual_value, t.total_value,
           t.break_option_to, t.guarantee_expiry, t.has_conflict,
           (c.source = 'scan' and exists (
              select 1 from extracted_fields f where f.contract_id = c.id and f.org_id = ${orgId}
                and f.is_current and f.trust in ('needs_review', 'not_found'))) as scan_needs_review,
           (select json_build_object(
                     'ar', max(f.value_num) filter (where f.lang = 'ar'),
                     'en', max(f.value_num) filter (where f.lang = 'en'))
              from extracted_fields f
             where f.contract_id = c.id and f.org_id = ${orgId} and f.is_current
               and f.trust = 'conflict' and f.field_key = 'notice_days'
            having count(*) > 0) as conflict,
           (select json_build_object('name', vc.name, 'email', vc.email) from vendor_contacts vc
             where vc.vendor_id = c.vendor_id and vc.org_id = ${orgId}
             order by vc.is_primary desc, vc.name limit 1) as contact,
           coalesce((select json_agg(json_build_object('id', d.id, 'name', d.name, 'kind', d.kind,
                                                       'date', d.signed_date, 'pages', d.pages)
                                     order by (d.kind <> 'master'), d.signed_date, d.created_at)
                       from documents d where d.contract_id = c.id and d.org_id = ${orgId}), '[]') as docs
      from v_contract_terms t
      join contracts c on c.id = t.contract_id
     where t.org_id = ${orgId}`);
  return res as unknown as Raw[];
}

const n = (s: string | null) => (s == null ? null : Number(s));

export function toRow(r: Raw, today: string): ContractRow {
  const input = {
    type: r.type,
    endDate: r.end_date,
    autoRenew: r.auto_renew,
    noticeDays: n(r.notice_days),
    breakOptionTo: r.break_option_to,
    guaranteeExpiry: r.guarantee_expiry,
  };
  const k = keyDate(input);
  const annual = n(r.annual_value);
  const total = n(r.total_value);
  return {
    id: r.contract_id,
    vendorName: r.vendor_name ?? "Unknown vendor",
    title: r.title,
    type: r.type,
    department: r.department ?? "—",
    owner: r.owner_name ?? "",
    contactName: r.contact?.name ?? "—",
    contactEmail: r.contact?.email ?? "",
    value: annual ? formatMoney(annual) : total ? formatMoney(total) : "—",
    oneOff: !annual && !!total,
    end: formatDate(r.end_date),
    renewal: r.auto_renew ? `Auto-renews ${n(r.renewal_term_months)} mo` : "No auto-renewal",
    status: statusBadge(
      {
        ...input,
        hasConflict: !!r.has_conflict,
        conflict: r.conflict ? { ar: Number(r.conflict.ar), en: Number(r.conflict.en) } : null,
        scanNeedsReview: r.scan_needs_review,
      },
      today,
    ),
    keyDate: k?.date ?? null,
    sortValue: annual ?? total ?? 0,
    source: sourceLabel(r.source),
    docs: r.docs.map((d) => ({
      id: d.id,
      name: d.name,
      kind: docKindLabel(d.kind),
      date: formatDate(d.date),
      pages: d.pages,
    })),
  };
}

export async function listContracts(
  orgId: string,
  today: string,
  filters: ContractFilters = {},
): Promise<ContractRow[]> {
  const rows = (await rawRows(orgId)).map((r) => toRow(r, today));
  return filterRows(sortRows(rows), filters);
}
