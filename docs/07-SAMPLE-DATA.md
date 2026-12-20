# 07 · Sample data

The brief grades the realism of the sample data, so it is a deliverable, not a fixture. All companies, people and numbers are **invented**; say so in the README and on the documents' footer ("Sample document — fictional parties").

## Sources of truth

- `samples/expected.json` — generated from `prototype/data.js`. Org, users, 11 vendors, 11 contracts with every field value and its expected trust status, obligations o1–o11, the 3 pending files, playbook, laws, company documents, agents, reports, integrations. **Every number and date in the sample contracts must match this file.**
- `samples/<slug>.json` — one per contract (you write these in T3): the full text of every document in the family, clause by clause, in English, Arabic or both.
- `samples/out/*.pdf` — generated PDFs (git-ignored; regenerate with `npm run samples`).

## `samples/<slug>.json` format

```jsonc
{
  "slug": "c-hayat",
  "documents": [
    {
      "docSlug": "d-hayat-msa", "kind": "master", "name": "Master services agreement",
      "date": "2024-04-01", "effectiveDate": "2024-04-01",
      "layout": "bilingual-columns",          // "en" | "ar" | "bilingual-columns" | "bilingual-sequential"
      "scan": false,                          // true → render to images with scan noise, no text layer
      "clauses": [
        { "no": "12.2", "heading": "Renewal", "topic": "renewal",
          "en": "This Agreement renews automatically for successive periods of twelve (12) months unless either party gives written notice of non-renewal at least sixty (60) days before the end of the then-current term.",
          "ar": "يتجدد هذا العقد تلقائياً لمدد متتالية مدة كل منها اثنا عشر (12) شهراً ما لم يخطر أحد الطرفين الطرف الآخر كتابياً بعدم رغبته في التجديد قبل تسعين (90) يوماً على الأقل من تاريخ انتهاء المدة السارية." }
      ]
    }
  ]
}
```

Write realistic contracts: 12–40 clauses for masters (definitions, scope, term, renewal, fees, price adjustment, payment, service levels, liability, indemnity, insurance, data protection, confidentiality, termination, force majeure, governing law and language, notices, signatures block), 2–6 for amendments, short SOWs and order forms. Saudi context: parties with CR numbers and Riyadh/Jeddah/Dammam addresses, SAR, VAT 15% mentioned in fees, Saudi law, Saudi courts or the Saudi Center for Commercial Arbitration. Use Arabic that a Saudi legal team would write (formal, «المادة»/«البند», «الطرف الأول»/«الطرف الثاني»).

## What each contract must exercise

| Slug | Must include (from expected.json) | Tests |
|---|---|---|
| c-hayat | Bilingual columns. Arabic notice **90** days, English **60**; language clause "Arabic prevails". +7% on renewal, **no liability cap clause at all**. Amendment 1 (adds 2 sites) and SOW (King Fahd Road site). | Conflict detection, not_found, amendments grouping, Flow A |
| c-alwaha | **Scanned Arabic**, 14 pages, no text layer. 98% patrol SLA with 5% credits. Personal data handled + DP clause. | Claude OCR path, Arabic extraction |
| c-rihla | English MSA + DPA annex + Order form 2026. 36-month renewal, no termination for convenience, increase 4% stated in the Order form only (expected trust needs_review). Cap SAR 4.5M. | Multi-document family, needs_review |
| c-burj | Arabic lease. One-time break option 1 Feb–30 Apr 2027. Fixed 3% escalation. | Break option dates, Arabic dates |
| c-fleet | Performance bank guarantee SAR 150K expiring 2027-01-15 (separate Guarantee document). **No liability cap clause.** | Guarantee expiry event, obligation o3, not_found |
| c-sehha | Insurance policy, ends 2027-01-31, SAR 5.6M; liability cap not applicable. | Insurance exceptions |
| c-fajr | Small catering agreement SAR 900K. | Simple baseline |
| c-nour | Telecom, liability cap SAR 500K **below 1× fees**. | Playbook ratio flag |
| c-tamkeen | SaaS HR system, handles personal data, **no data protection clause**. | Playbook "required" flag |
| c-asas | One-off fit-out works contract SAR 2.8M, no auto-renewal. | total_value vs annual |
| c-tharwa | NDA, Arabic and English. | NDA exclusions |

Plus two sets of extra files:
- **Pending review (seeded)** — the three entries in `expected.json.pending`: "Gulf Print Co. – Printing services.pdf" (ready for review), "Saudi Fleet Logistics – Bank guarantee.pdf" (scan; amount unreadable on page 1), "Rihla Cloud – Order form 2027 (draft).docx" (not signed: keep as draft?). Seed them as documents with those `status_reason`s.
- **Live-upload demo files** in `samples/out/upload-demo/` (the three the prototype's upload modal shows): "Gulf Print Co. – Printing services.pdf" (clean, new vendor), "Hayat Facilities – Amendment 2.pdf" (must group with Hayat), "Warehouse lease – Dammam (scan).pdf" (scan with an unreadable page 3 → Needs review).

Put at least one Hijri date in an Arabic document (with its Gregorian equivalent in the expected values) to test the conversion rule.

## Generating the PDFs — `npm run samples` (T3)

- Render each document's clauses to HTML (one template; A4; Figtree for English, a proper Arabic font such as Noto Naskh Arabic or IBM Plex Sans Arabic for Arabic; `dir="rtl"` for Arabic blocks; bilingual-columns = two columns, English left, Arabic right).
- Print HTML → PDF with Playwright/Chromium (it shapes Arabic correctly and produces a real text layer).
- `scan: true` → render each page to PNG at 150 dpi, add slight rotation (±0.6°), gray noise and blur, and write an **image-only** PDF (no text layer) with `pdf-lib`.
- Footer on every page: page n of N · "Sample document — fictional parties".

## Golden seed — `npm run db:seed`

The demo must not depend on live AI, so the seed is built **without** calling Claude:
1. Org, users, vendors + contacts, playbook (+ `check_json`), laws, company docs, agents, reports (specs from `05-AI-PIPELINES.md §6`), integrations, reminder rules — from `expected.json`.
2. For each contract: documents from `samples/<slug>.json`; upload the generated PDFs to Storage; `pages` from the PDF text layer (`unpdf`) or, for scans, from the source JSON text; `clauses` straight from the source JSON (so ids are stable and pairs are linked).
3. `extracted_fields` from `expected.json` with `set_by='seed'`, the trust status given there, each pointing at the clause whose `topic` and text contain the value (resolve by clause `no` listed in the sample JSON — add an `"evidence": {"field_key": "12.2"}` map per document to make this exact), with the quote taken from that clause.
4. Obligations o1–o11, then run the dates engine for every contract.
5. The 3 pending documents with their `status_reason`.

`npm run db:reset` = drop + migrate + seed, used by "Reset demo data → sample". "Reset → empty" seeds only org, users, playbook, laws, agents, reports.

## Evals use the same files

`npm run eval` runs the real pipeline on `samples/out/*.pdf` and scores it against `expected.json` (see `05-AI-PIPELINES.md §12`). The golden seed is the answer key; the eval shows how close live extraction gets.
