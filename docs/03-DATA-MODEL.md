# 03 · Data model

The reference DDL is `db/schema.sql` (tested on PostgreSQL 16). Write the Drizzle schema in `src/lib/db/schema.ts` to match it, then generate migrations from Drizzle. If you change the model, change `db/schema.sql` too and note it in `docs/DECISIONS.md`.

## How the pieces relate

```
orgs ─┬─ users
      ├─ vendors ── vendor_contacts
      ├─ contracts ─┬─ documents ── pages
      │             │      └────── clauses (one row per clause, AR and EN twins linked)
      │             ├─ extracted_fields  (every value, with quote + clause + trust)
      │             ├─ obligations
      │             └─ contract_events   (dates engine output, rebuilt per contract)
      ├─ playbook_rules · kb_documents
      ├─ reminder_rules ── reminders (simulated)
      ├─ saved_searches · reports · agents ── agent_runs
      └─ ask_logs · llm_calls · audit_log · integrations
```

**A contract is a family.** The master agreement and its amendments, SOWs, order forms and annexes are `documents` under one `contracts` row. Classification decides the family (see `05-AI-PIPELINES.md §2`).

**`extracted_fields` is the source of truth for every contract value.** The `contracts` table holds only org metadata (title, type, department, owner, source). Screens read values through `v_contract_terms` (listing) or `extracted_fields` directly (viewer, dates engine). One field can have several rows:
- **Amendments**: a value from a later-effective document sets `is_current=false` on the earlier one.
- **Bilingual conflict**: an AR row and an EN row, both `is_current`, sharing `conflict_group`, both `trust='conflict'` until resolved.
- **Person's edit**: new row `set_by='person'`, `trust='verified'`; the AI row becomes `is_current=false` (kept for history).

**Where a document's dates come from.** `documents.date_quotes` (added in T7, jsonb) holds `{signed?, effective?: {date, clauseId, clauseNo, quote}}`: the clause and exact quote Extract read the signed and effective dates from, kept only when the quote is in that clause. When present, these dates replace Classify's first reading in `signed_date` / `effective_date` (which order amendments, rule 6 of 05 §4).

**Where a clause sits on the page.** `pages.words` holds the text layer's word boxes; `clauses.boxes` (added in T5) holds the clause's own rectangles, `[{page, x, y, w, h}]` in PDF points from the top-left, recorded by the samples generator when it renders the PDF (`samples/out/<docSlug>.boxes.json`). The viewer highlights a clause with `boxes` in every language and falls back to `words` only when `boxes` is null (Arabic comes back from a text layer in visual order, so word matching can't place it).

**Calculated values** (opt-out deadline, decision window) are never stored in `extracted_fields`. They live in `contract_events` with `basis` text and the ids of the fields they came from, and are shown with the Calculated badge.

## Field registry

The fixed list of fields Extract fills. Define it once in `src/lib/fields.ts` (key, label, type, unit, topic, viewer group) and use it in the extraction schema, the viewer, Compare and Reports. The **prototype key** column maps to `prototype/data.js`, which is also the expected value for evals.

| field_key | Label (viewer) | Type | Unit | Topic | Viewer group | Prototype key |
|---|---|---|---|---|---|---|
| `parties` | Parties | json `[{name, name_ar, role, cr}]` | | parties | Terms | vendor |
| `contract_type` | Type | text | | parties | Terms | type |
| `start_date` | Start date | date | | term | Terms | start |
| `end_date` | End date | date | | term | Terms | end |
| `governing_law` | Governing law | text | | governing_law | Terms | law |
| `contract_language` | Language | text (e.g. "Arabic and English; Arabic prevails") | | language | Terms | language |
| `prevailing_language` | — (used by Check) | text `ar`/`en`/null | | language | — | — |
| `auto_renew` | Auto-renewal | bool | | renewal | Renewal | autoRenew |
| `renewal_term_months` | Auto-renewal | num | months | renewal | Renewal | renewalTerm |
| `notice_days` | Notice period | num | days | renewal | Renewal | notice (AR) / noticeAlt (EN) |
| `break_option_from` | Break option | date | | break_option | Renewal | breakFrom |
| `break_option_to` | Break option | date | | break_option | Renewal | breakTo |
| `annual_value` | Value | num | SAR | fees | Financials | annual (recurring) |
| `total_value` | Value | num | SAR | fees | Financials | annual when oneOff |
| `payment_terms` | Payment | text | | payment | Financials | payment |
| `price_increase_pct` | Price increase | num | % | price_increase | Financials | increase |
| `price_increase_cap_pct` | Price increase | num | % | price_increase | Financials | increaseCap |
| `guarantee_amount` | Guarantee | num | SAR | guarantee | Financials | guarantee |
| `guarantee_expiry` | Guarantee expires | date | | guarantee | Financials | guaranteeExpiry |
| `liability_cap_amount` | Liability cap | num | SAR | liability | Risk and protections | cap |
| `liability_cap_basis` | Liability cap | text ("12 months' fees", "aggregate") | | liability | Risk and protections | — |
| `termination_summary` | Termination | text | | termination | Risk and protections | termination |
| `termination_for_convenience` | — (used by playbook) | bool | | termination | — | derived |
| `data_protection` | Data protection | text `Yes`/`No`/`n/a` | | data_protection | Risk and protections | dp |
| `personal_data` | — (used by playbook) | bool | | data_protection | — | personalData |
| `sla_summary` | Service levels | text | | sla | Risk and protections | sla |

Obligations are extracted into `obligations`, not fields.

`Not found` is a real result: when the model searched and the contract has no such clause, store a row with `trust='not_found'`, no value, no clause. That is how "No liability cap found" reaches the brief and Compare.

## Trust status rules (set by Check, see `05-AI-PIPELINES.md §4`)

| trust | When |
|---|---|
| `verified` | A person confirmed or edited it, or seed data marked it verified |
| `ai_read` | Quote found in the cited clause, confidence ≥ 0.80, no conflict |
| `needs_review` | Quote not found, or confidence < 0.80, or two documents disagree without a clear amendment order |
| `conflict` | Arabic and English versions of the same field disagree |
| `calculated` | Only in `contract_events` (dates engine) |
| `not_found` | Model reports the contract has no such clause |

Prototype codes map as: `v`→verified, `a`→ai_read, `r`→needs_review, `c`→conflict, `n`→not_found.

## Conventions

- Primary keys are UUIDs; seed rows also keep a stable `slug` (contracts) so tests can find "c-hayat".
- Timestamps `timestamptz`; business dates `date`. "Today" comes from `getToday()` (DEMO_TODAY).
- Money is `numeric` in SAR. Format with one helper (`SAR 2.4M`, `SAR 900K`).
- Never delete extracted rows on re-extraction of the same document: mark old rows `is_current=false`, insert new ones. Hard-delete only when the document is deleted.
- Reports and Compare may query only `v_contract_terms`, `v_events`, `v_obligations` (enforce in code: the SQL compiler only emits these names).
