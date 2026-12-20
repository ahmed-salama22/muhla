# 05 · AI pipelines

Principle: **Claude reads and writes language; code decides.** Every AI step below has: model, input, output schema (zod, and the same as a JSON tool schema), the prompt, and the code checks that run after it. Prompts live in `src/lib/ai/prompts/<step>.ts` and export `PROMPT_VERSION` (e.g. `extract@1`); bump it when you change a prompt.

## 0. LLM gateway — `src/lib/ai/gateway.ts`

The only module that imports `@anthropic-ai/sdk`.

```ts
type Step = 'read.ocr' | 'classify' | 'extract' | 'search.understand' | 'compare.plan'
          | 'report.plan' | 'ask.contract' | 'ask.portfolio' | 'brief' | 'agent.test';

callStructured<T>(step: Step, opts: {
  system: string; messages: MessageParam[]; schema: ZodType<T>; toolName: string;
  maxTokens?: number; orgId: string;
}): Promise<T>

streamStructured(step, opts): AsyncIterable<{type:'delta', text} | {type:'final', value}>
```

- **Model per step** (env, so it's one setting):

  | Step | Model | Why |
  |---|---|---|
  | `read.ocr`, `extract`, `compare.plan`, `report.plan`, `ask.*`, `brief`, `agent.test` | `MODEL_SMART` = `claude-sonnet-5-5` | accuracy matters |
  | `classify`, `search.understand` | `MODEL_FAST` = `claude-haiku-5-5` | short, frequent, easy |

  If evals show a field group Sonnet gets wrong, try `claude-opus-5-5` for that step only (one env var).
- **Structured output**: force a tool call — `tools:[{name, input_schema}]`, `tool_choice:{type:'tool', name}`. Parse the tool input with the zod schema. On parse failure: one retry with the zod error appended as a user message. Second failure → throw `AiOutputError` (callers turn it into `needs_review` or "not found").
- **Retries**: 2 retries with backoff on 429/5xx/overloaded; timeout 90 s for `extract`, 45 s otherwise.
- **Budget**: before each call, sum `llm_calls.cost_usd` for today; if ≥ `DAILY_AI_BUDGET_USD`, throw `BudgetExceeded` (UI: "Mohla's AI is resting for today; everything already read still works").
- **Logging**: insert one `llm_calls` row per call (step, model, prompt_version, tokens, latency, ok/error). Cost = tokens × price from `src/lib/ai/prices.ts`. **Fill the prices from Anthropic's pricing page; don't guess.** If unknown, store null.
- **Prompt caching**: mark the long, stable system prompts (extract, ask) with `cache_control` so repeated calls are cheaper.
- Never log document text or answers to the console in production.

## 1. Read — `src/lib/ingest/read.ts` (code first, Claude only when needed)

| File | Path |
|---|---|
| PDF | `unpdf`: text and word positions per page |
| DOCX | `mammoth` → text (one logical page per ~3,000 chars) |
| JPG/PNG | Claude OCR directly |

**Per-page quality check** on the PDF text layer; send the page to Claude OCR if any fails:
- fewer than 40 non-space characters (a scan);
- more than 5% of Arabic letters are presentation forms (U+FB50–U+FDFF, U+FE70–U+FEFF);
- Arabic words look reversed: more than 30% of Arabic tokens end with a letter-form that only appears word-initially (heuristic; keep it simple and tested).

**Claude OCR** (`read.ocr`, Sonnet): send the page as an image (render with pdfjs at 150 dpi) or the PDF page as a document block.
- System: "You transcribe contract pages exactly. Output the text of the page in reading order. Keep Arabic in Arabic script and English in English. Keep clause numbers and headings on their own lines. Do not summarize, translate, correct or add anything. Mark unreadable parts as [illegible]."
- Tool output: `{ text: string, language: 'ar'|'en'|'bilingual', illegibleRatio: number }`.
- `illegibleRatio > 0.2` → document `needs_review` with reason "Page N is hard to read".
- OCR pages store `words = null` (the viewer shows the text panel for them).

Then normalize: NFKC (folds presentation forms), strip tatweel U+0640, keep diacritics in stored text but strip them in the search/quote-matching copy, Arabic-Indic digits → ASCII digits in the matching copy.

## 1b. Segment into clauses — `src/lib/ingest/segment.ts` (code)

Split the document text into clauses at headings:
- English: lines starting `^\s*(\d+(\.\d+)*)[.)]?\s+\S` or `^(Clause|Article|Section)\s+\d+`.
- Arabic: lines starting `^\s*(المادة|البند|الفقرة)\s+[\d٠-٩]+` or `^\s*[\d٠-٩]+(\.[\d٠-٩]+)*\s*[-–.)]`.
- Keep `clause_no`, `heading` (rest of the heading line, if short), `text`, `lang` (Arabic letter ratio > 0.5 → ar), page range, char offsets.
- **Bilingual pairing**: in a document detected as bilingual, pair AR and EN clauses with the same `clause_no` (`pair_clause_id`). Side-by-side columns from the text layer: if a page's words split into two x-columns by script, segment each column separately.
- No headings found → split by blank-line paragraphs, `clause_no = null`.
- Unit-test with the Hayat sample (bilingual) and the scanned Al-Waha sample.

## 2. Classify (`classify`, Haiku)

Input: first ~6,000 characters of the document + the list of existing contracts `[{id, vendor, title, type}]` for this org.

System prompt:
```
You classify signed contract documents for a Saudi company. Answer only with the tool.
Decide: what kind of document this is; who the counterparty (vendor) is; whether it belongs to one of the
existing contracts listed (an amendment, SOW, order form, annex or schedule of it) or starts a new contract.
Use the parties, titles, reference numbers and dates in the text. If unsure whether it belongs to an existing
contract, say new and lower your confidence. Never invent a vendor name that is not in the text.
```
Output:
```ts
{
  kind: 'master'|'amendment'|'sow'|'order_form'|'annex'|'schedule'|'guarantee'|'nda'|'policy'|'other'|'not_a_contract',
  title: string,                       // short, plain: "Facility management services"
  contractType: string,                // "Master services agreement", "Lease", "Insurance policy", ...
  vendor: { name: string, nameAr?: string, crNumber?: string, city?: string },
  belongsToContractId: string | null,  // one of the given ids, or null
  language: 'ar'|'en'|'bilingual',
  signedDate?: string, effectiveDate?: string,   // ISO
  confidence: number                   // 0–1
}
```
Code after: `not_a_contract` → `failed` "This file doesn't look like a contract". Match vendor by `name_norm` or `cr_number`, else create. `belongsToContractId` with confidence ≥ 0.7 → join that family ("Ready: grouped with …"); else create a new contract.

## 3. Extract (`extract`, Sonnet)

Input: the document's clauses as a numbered list — each line `⟦clauseId⟧ [clause_no] heading — text` (AR and EN clauses both included for bilingual docs), plus document kind and dates. For amendments, also give the current values of the family so the model reports only what this document changes.

System prompt (cache it):
```
You read one signed contract document and record its key terms for a contract management system used by
legal, procurement and finance teams in Saudi Arabia.

Rules:
- Use only this document's text. Never use outside knowledge or assumptions about typical contracts.
- For every value, give the clause id it comes from and an exact quote: words copied character for character
  from that clause, 5 to 40 words, enough to prove the value.
- If the document is bilingual, read the Arabic and the English separately. When they state a term differently,
  record BOTH, each with its own language, clause id and quote. Do not choose between them.
- If the document has no clause for a field, return the field with found=false. "Not found" is a valid answer.
  Do not infer a value from other clauses.
- Numbers: convert Arabic-Indic digits to ASCII; money in SAR as a plain number (2400000); percentages as numbers (7).
  Durations: notice in days, terms in months. Convert "three months' notice" to 90 days only if the clause says
  months — record the original words in the quote.
- Dates: ISO yyyy-mm-dd. If a date is Hijri, convert it to Gregorian and say so in `note`.
- Confidence: 0.9+ when the clause states the value directly; 0.6–0.8 when you had to combine clauses or
  interpret wording; below 0.6 when unsure.
- For each clause you used, also give its topic.
- Obligations: list duties that have a date, a recurrence or an amount (payments, reports, guarantees, insurance,
  notices, service levels). Say whose duty it is: ours (the company, the client) or theirs (the vendor).
- For an amendment: record only the fields this document adds or changes.
```
Tool output (zod; one entry per registry field — see `03-DATA-MODEL.md`):
```ts
{
  fields: Array<{
    key: FieldKey,
    found: boolean,
    values: Array<{                    // 1 value normally; 2 when AR and EN disagree
      lang: 'ar'|'en',
      valueText?: string, valueNum?: number, valueDate?: string, valueBool?: boolean, valueJson?: unknown,
      unit?: 'SAR'|'days'|'months'|'%',
      clauseId: string, quote: string, confidence: number, note?: string
    }>
  }>,
  clauseTopics: Array<{ clauseId: string, topic: ClauseTopic }>,
  obligations: Array<{
    title: string, type: ObligationType, direction: 'ours'|'theirs', dueDate?: string, recurrence?: string,
    amount?: number, ownerHint?: string, consequence?: string, clauseId: string, quote: string, confidence: number
  }>,
  prevailingLanguage: 'ar'|'en'|null
}
```
Large documents (> ~60 pages): run Extract per field group (Terms+Renewal, Financials, Risk, Obligations) as separate advance steps.

## 4. Check — `src/lib/ingest/check.ts` (code only)

For each extracted value, in order:
1. **Clause exists** in this document; else `needs_review` "Cited clause not found".
2. **Quote check**: normalize both (NFKC, strip diacritics and tatweel, unify alef/yaa/taa marbuta, digits to ASCII, collapse whitespace, lowercase Latin). Quote must be a substring of the clause text. If not, token-overlap ≥ 0.9 → accept with `trust_reason` "Quote matched approximately". Else `needs_review` "Quote not found in clause N".
3. **Confidence** < 0.80 → `needs_review` "Low confidence".
4. **Conflict**: same field has an `ar` and an `en` value that differ (numbers unequal, dates unequal, normalized text unequal) → both `conflict`, same `conflict_group`, reason "Arabic says X, English says Y". If `prevailingLanguage` is known, add it to the reason ("Arabic prevails per clause 22") — **don't auto-resolve**; a person resolves.
5. **Not found** → row with `trust='not_found'`.
6. **Amendments**: when a document with a later `effective_date` in the same family sets a field, mark earlier rows `is_current=false` and set `superseded_by` on the earlier clause.
7. Otherwise `ai_read`.

Document status after Check: any `needs_review` on a field that feeds dates (end_date, notice_days, auto_renew, renewal_term_months, break_option_*) or any page with `illegibleRatio > 0.2` → document `needs_review` (listed in Pending review). Else `ready`. Conflicts don't block `ready`; they show on the field and the status badge.

Then run **playbook check** (§7) and **dates engine** (§8) for the contract.

## 5. Search understand (`search.understand`, Haiku)

Input: the user's query. Output:
```ts
{ concepts: string[],          // human labels for chips, max 3: "Termination and exit rights"
  topics: ClauseTopic[],       // max 3
  termsEn: string[], termsAr: string[] }   // search words incl. synonyms, max 8 each
```
Prompt: "You turn a search over contract clauses into search terms. Give the legal concepts the person means, the clause topics that cover them, and English and Arabic words and synonyms that such clauses use (e.g. termination → terminate, end, cancel, إنهاء, فسخ). Don't answer the question."
Cache results by normalized query in memory (and optionally a table). Fallback if the call fails: use the prototype's `SRCH_CONCEPTS` keyword table (port it to `src/lib/search/concepts.ts`).

SQL: `ts_rank` on `clauses.tsv` with `websearch_to_tsquery('english', terms) || plainto_tsquery('simple', termsAr)`, union clauses where `topic = any(topics)` (meaning match), exclude superseded clauses, then the prototype's scoring (`01-PRODUCT-SPEC.md §4.1`). Highlight hits in the UI.

## 6. Report plan (`report.plan`, Sonnet)

Output is a **ReportSpec** (zod in `src/lib/reports/spec.ts`); the compiler only knows these:
```ts
{
  supported: boolean, reasonIfNot?: string,
  title: string,
  metric: 'committed_spend' | 'contract_count' | 'upcoming_events' | 'playbook_issues' | 'category_share' | 'obligations_due',
  groupBy?: 'department' | 'vendor' | 'vendor_category' | 'contract_type' | 'month' | 'event_type',
  filters?: { year?: number, department?: string, vendorCategory?: string, withinDays?: number,
              eventTypes?: EventType[], autoRenewOnly?: boolean, minAnnualValue?: number },
  panels: Array<'kpis' | 'bars' | 'table'>
}
```
Prompt: "Turn the question into a report spec using only the metrics, groupings and filters listed. If the question needs data that is not in the list (for example invoices paid, savings achieved, market prices), set supported=false and say what is missing. Never estimate."
The compiler (`compile.ts`) maps each metric to a fixed SQL template over `v_contract_terms`, `v_events`, `v_obligations`, with parameters — never string-concatenated user text. Seed specs for the four prototype reports:
- r1 "What is our committed spend by department for 2027?" → committed_spend, groupBy department, year 2027, kpis+bars (+ "Largest contracts" bars, "Renews if nobody acts" KPI).
- r2 "Which contracts renew or expire in the next 6 months?" → upcoming_events, withinDays 182, kpis+table.
- r3 "Which vendors hold more than half of their category's spend?" → category_share, bars+table.
- r4 "Which contracts break our playbook, and on what?" → playbook_issues, kpis+table.

## 7. Playbook check — `src/lib/playbook/check.ts` (code)

`playbook_rules.check_json` examples (seed these from `prototype/data.js` playbook and `COLS.*.bad` in `prototype/app.js`):
```json
{ "field": "liability_cap_amount", "rule": "missing", "except_types": ["Insurance policy","NDA"], "message": "No cap found: liability may be unlimited" }
{ "field": "liability_cap_amount", "rule": "ratio_below", "of": "annual_value", "value": 1, "message": "Below playbook: at least 1× yearly fees" }
{ "field": "price_increase_pct", "rule": "above", "value": 5, "message": "Above playbook: at most 5%" }
{ "field": "price_increase_pct", "rule": "above_without_cap", "value": 3, "cap_field": "price_increase_cap_pct", "message": "Uncapped increase" }
{ "field": "notice_days", "rule": "above", "value": 90, "message": "Above playbook: at most 90 days" }
{ "field": "notice_days", "rule": "conflict", "message": "Languages conflict" }
{ "field": "renewal_term_months", "rule": "at_least", "value": 36, "message": "Above playbook: 12 months preferred" }
{ "field": "termination_for_convenience", "rule": "is_false_and_no_break", "message": "No exit right" }
{ "field": "data_protection", "rule": "equals_when", "value": "No", "when_field": "personal_data", "when_value": true, "message": "Required: vendor handles personal data" }
```
Pure function `checkContract(terms, rules) → Flag[]`; used by Compare, the brief, Reports r4, and the viewer. Unit-test it against the prototype's flags.

## 8. Dates engine — `src/lib/dates/engine.ts` (code)

Pure function `computeEvents(fields, obligations, today) → Event[]`, then `recompute(contractId)` replaces that contract's `contract_events` and regenerates simulated `reminders`.

- **Notice to use**: if `notice_days` is in conflict and unresolved, use the **larger** number of days (earlier deadline) and set `basis` to say so ("Arabic 90 vs English 60 — using the earlier deadline until resolved"). If resolved or single value, use it.
- **Opt-out deadline** (auto-renewing only) = `end_date − notice_days`. Label "Opt-out deadline".
- **Decision window** = from opt-out − 120 days to opt-out (type `decision_window`, with `end_date`).
- **Renewal** = `end_date` when auto-renewing ("Renews for N months"); **Expiry** = `end_date` when not.
- **Break option** opens/closes from `break_option_from/to`.
- **Guarantee expiry** from `guarantee_expiry`; insurance policies' `end_date` is also an expiry.
- **Obligations**: one event per open obligation with a due date. Status: done → done; due < today → overdue; due ≤ today+14 → due; else upcoming.
- **Next key date** for the Contracts table = earliest future event among optout, renewal, expiry, option_closes, guarantee_expiry.
- Unit tests: Hayat → opt-out **2026-12-31**, window from 2026-09-02; Burj → break window 2027-02-01 to 2027-04-30; Saudi Fleet → guarantee expiry 2027-01-15. Check every date against `prototype/data.js` + `prototype/app.js optOut/events`.

## 9. Ask, brief

**Route** (`src/lib/ask/route.ts`, code): question matches `/renewal brief/i` → `brief` (contract from scope, or vendor name in the question); `contractId` given → `ask.contract`; else → `ask.portfolio`.

**Context**
- `ask.contract`: all current clauses of the family (all documents, ordered: master, then amendments by date), each as `⟦clauseId⟧ Document · clause_no heading: text`, plus the current fields with trust and the contract's events. ~11 contracts × ≤ 40 pages fits easily; if a family exceeds ~150k tokens, include fields + the clauses whose topics match `search.understand` of the question (note it in DECISIONS).
- `ask.portfolio`: a compact table of every contract's current fields (one line per contract, field=value⟦clauseId⟧), open obligations, events in the next 180 days, playbook flags, vendor shares. This is how portfolio questions are answered completely (no top-k search).

**Generate** (Sonnet, streamed). System prompt (cache it):
```
You answer questions about the company's signed contracts for legal, procurement and finance staff.
Use only the context given. Every statement about a contract must cite the clause it comes from with its id,
written as ⟦id⟧ right after the statement. If the context does not answer the question, say so plainly and
set found=false — never guess or use general knowledge about contracts. Values marked conflict or needs_review
must be described as such. Dates and money exactly as in the context. Be brief: short sentences or a short list.
You are not a lawyer; don't give legal advice, describe what the contracts say.
```
Output: `{ found: boolean, answer: string /* markdown with ⟦clauseId⟧ markers */ }`.

**Cite check** (`cite-check.ts`, code): extract all ⟦id⟧; drop ids not present in the context (record in `ask_logs.dropped_citations`); renumber the rest as `[[1]]`, `[[2]]`… in order of first use; return citations `[{n, clauseId, documentId, label}]`. If `found=true` but no valid citation remains → replace the answer with the not-found message.

**Brief** (`brief.ts`): code builds the facts (Key dates, What we pay, Leverage, Risks) from fields, events, playbook flags and vendor shares exactly as `prototype/app.js brief()`; Sonnet writes only the **Suggested ask** (1–2 sentences) from those facts with the same citation rule. Each fact line carries its field's clause citation.

## 10. Compare plan (`compare.plan`, Sonnet)

Output: `{ columns: FieldKey[] (1–5, from: liability_cap_amount, price_increase_pct, notice_days, renewal_term_months, termination_summary, data_protection, payment_terms, governing_law), filter: { vendorCategory?, department?, contractType?, excludeTypes: ['NDA'] }, conceptChips: string[] }`. Prompt: "Pick the columns and the row filter for a side-by-side table that answers the question. Use only the listed columns and filter values. Don't answer the question." Fallback on failure: the prototype's regex `runCompare`. Values, display text and flags come from code (`playbook.check`), matching `COLS` in the prototype.

## 11. Agent test run (`agent.test`)

Build the portfolio context (or a brief when the task asks for one), then Sonnet writes the message the agent would send: `{ subject?: string, body: string /* with ⟦id⟧ */ }`. Same cite check. Show it as a preview; `sent=false`. Vendor-addressed actions are always labeled "Draft — a person sends it".

## 12. Evals — `scripts/eval.ts`

- Run Read → Classify → Extract → Check on every sample PDF in `samples/out/`.
- Compare each field with the expected value in `samples/<slug>.json` (same values as `prototype/data.js`): exact for dates and numbers; normalized string match for text; for conflicts, both values must be found and marked conflict.
- Write `docs/evals/accuracy.md`: table fields × contracts (✓ / ✗ / not found), per-field accuracy, overall, cost and time per document, and the list of misses with the model's quote. This table goes into the submission.
- Retrieval check for Quick Search: 20 queries with the clause keys that should come back (`samples/search-queries.json`); report recall@10.
