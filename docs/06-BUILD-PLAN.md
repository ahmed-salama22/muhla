# 06 · Build plan

One task per agent session, in order. Each task lists what to read, what to build, and **Done when** — checks the agent runs itself before committing. Suggested effort: **High** for tasks marked ★ (data and AI), **Medium** for the rest.

> **Scope decision (20 Dec 2026, revised):** built for real — Contracts (table, viewer, verify/edit/resolve), **live upload** (Read → Classify → Extract → Check), **Renewals** with reminder rules, and the **renewal brief**. Everything else is Simulated (see 01 §4), including Quick Search, Saved searches and AI reports. Do the tasks in the order below.

| Order | # | Task | Read |
|---|---|---|---|
| ✅ | T0 | Project setup | CLAUDE.md, 02 |
| ✅ | T1 | App shell and design port | 08, 01 §3 |
| ✅ | T2 ★ | Database, Drizzle schema, migrations | 03, db/schema.sql |
| ✅ | T3 ★ | Sample contracts and PDFs | 07 |
| ✅ | T4 | Golden seed | 07, 03 |
| ✅ | T5 | Contracts tab, Pending review, document viewer (read-only) | 01 §4.3 §4.5, 08 |
| ✅ | T9 | Viewer actions: verify, edit, resolve, audit | 01 §4.5, 04 |
| ✅ | T6 ★ | LLM gateway + Read + Segment + Classify | 05 §0–2 |
| ✅ | T7 ★ | Extract + Check + live upload flow | 05 §3–4, 01 §4.4 |
| ✅ | T10 ★ | Dates engine + Renewals + reminder rules | 05 §8, 01 §4.7 |
| 3 | T12 ★ | Renewal brief + cite check (brief only) | 05 §9, 01 §4.6 |
| 4 | T11 | Simulated screens: Quick Search, Saved searches, AI reports, Obligations, Vendors, Agents, Knowledge base, Integrations | 01 §4 scope note, prototype |
| 5 | T16 | Hardening (trimmed) | 01 §5, 02 |
| 6 | T17 | Deploy + README + E2E flows | 01 §2 |
| Simulated | T13 | Quick Search — now Simulated inside T11 | — |
| Simulated | T14 | AI reports — now Simulated inside T11 | — |
| Stretch | T8 ★ | Evals | 05 §12, 07 |
| Cut | T15 | Agents (now Simulated inside T11) | — |


---

### T0 — Project setup
Build: Next.js App Router + TypeScript (strict), ESLint, Prettier, Vitest, Playwright; scripts from CLAUDE.md; `src/` layout from `02-ARCHITECTURE.md`; `.env.example` (already provided — keep it); `docs/BUILD-LOG.md` and `docs/DECISIONS.md` exist.
**Done when:** `npm run dev` serves a page; `npm run typecheck && npm run lint && npm test` pass; `npm run build` passes; first commit pushed.

### T1 — App shell and design port
Build: `globals.css` from the prototype, fonts, Font Awesome, layout with collapsible dark nav (items per `NAV`), user block with menu (View as, Reset demo data), Assistant panel host (empty), drawer/modal/toast hosts, a route per tab rendering its page header and empty state from the prototype.
**Done when:** every nav item routes; collapsing works; side-by-side screenshots of the shell and two empty pages look the same as the prototype; View as switches the name/role in the user block (cookie).

### T2 ★ — Database
Build: Drizzle schema matching `db/schema.sql` exactly (enums, views via SQL migration), DB client, `npm run db:migrate`, `src/lib/fields.ts` (field registry from 03), `getToday()`, money/date format helpers with tests.
**Done when:** migration runs on a fresh Supabase database; `select * from v_contract_terms` works (empty); format helper tests pass (`SAR 2.4M`, `31 Dec 2026`); `getToday()` returns DEMO_TODAY.

### T3 ★ — Sample contracts and PDFs
Build: `samples/<slug>.json` for the 11 contracts (texts per 07, values per `expected.json`, `evidence` map per document), the pending files and the 3 upload-demo files; `npm run samples` generating PDFs (bilingual columns, Arabic, scanned image-only).
**Done when:** a script verifies every expected value appears in the cited clause text of the sample JSON; all PDFs open; `unpdf` reads the text layer of non-scans and returns ~no text for scans; Arabic renders correctly in a PDF viewer (check two pages by eye with Playwright screenshots).

### T4 — Golden seed
Build: `scripts/seed.ts` per 07 (no AI calls), `npm run db:seed`, `npm run db:reset`, `POST /api/demo/reset`.
**Done when:** after reset, `v_contract_terms` returns 11 rows whose values equal `expected.json`; Hayat has two conflicting notice rows (90 ar, 60 en); Hayat has a not_found liability cap; 3 pending documents exist; obligations o1–o11 exist.

### T5 — Contracts, Pending review, viewer (read-only)
Build: `GET /api/contracts`, `/api/contracts/:id`, `/api/documents/:id`; Contracts page (table, filters, expand family, status badges, row menu with Open/Delete); Pending review tab; viewer overlay + route with pdf.js rendering, clause highlight via word positions, text panel for scans, Extracted tab with trust badges (actions disabled until T9), document switcher.
**Done when:** the Contracts table matches the prototype for the seed (order, values, badges); opening Hayat shows the conflict field; clicking a field highlights its clause on the page; Al-Waha (scan) shows the text panel.

### T6 ★ — Gateway, Read, Segment, Classify
Build: `gateway.ts` per 05 §0 (tool-forced structured output, zod, retries, budget, `llm_calls`), prices file with TODO values for the person to fill, `read.ts` with quality checks + OCR, `segment.ts`, `classify.ts`; `POST /api/uploads`, `POST /api/documents/:id/advance` for steps up to `classifying`.
**Done when:** unit tests for quality checks and segmentation pass on Hayat (bilingual pairs) and Al-Waha (scan); uploading `upload-demo/Hayat Facilities – Amendment 2.pdf` classifies as amendment and joins Hayat; an `llm_calls` row exists per call.

### T7 ★ — Extract, Check, upload flow
Build: `extract.ts`, `check.ts` (all rules in 05 §4), playbook check hook, the remaining advance steps, upload modal UI with per-step progress and result badges, Pending review actions (Retry, Delete).
**Done when:** uploading the 3 demo files ends with: Gulf Print "Ready: N values found" (new vendor created); Hayat Amendment 2 "Ready: grouped with Hayat Facilities Services"; Dammam scan "Needs review: page 3 …"; values show in the viewer with quotes and trust badges.

### T8 ★ — Evals
Build: `scripts/eval.ts` per 05 §12 and `samples/search-queries.json` (20 queries).
**Done when:** `npm run eval` writes `docs/evals/accuracy.md` with the field × contract table, per-field accuracy, cost and time per document. Record the numbers in BUILD-LOG. If a field group is below 80%, adjust the prompt (bump PROMPT_VERSION) and re-run once; note the change.

### T9 — Viewer actions
Build: verify, edit, resolve conflict endpoints + UI, audit log writes, recompute events after each change, last-5 audit entries in the event drawer.
**Done when:** Flow A works on seed data up to "trust becomes Verified, opt-out stays 31 Dec 2026" (Playwright `flow-a.spec.ts`; T12 extends it with the brief), and the audit log has the entries.

### T10 ★ — Dates engine and Renewals
Build: `engine.ts` (pure, unit-tested per 05 §8), `recompute`, events API, summary API, Renewals page (summary card, legend with tooltips, calendar, timeline, event drawer), reminder rules CRUD + simulated reminders.
**Done when:** unit tests: Hayat opt-out 2026-12-31 and window from 2026-09-02, Burj break window, Fleet guarantee 2027-01-15; the calendar and timeline match the prototype for 2026 and 2027; Flow B works (`flow-b.spec.ts`).

### T11 — Simulated screens
Build, read-only, matching the prototype: **Quick Search** (home: search box, mode switch, role chips; submitting any query shows the prototype's result set for the closest example query, with a "Simulated" note), **Saved searches** (prototype list; run shows the stored result), **AI reports** (saved reports r1–r4 rendered from the seeded database views with real numbers; "Generate" for the prototype's example question "committed spend by department for 2027" shows report r1, any other question shows "Simulated in this slice"; Export shows a toast), **Obligations**, **Vendors**, **Agents**, **Knowledge base**, **Integrations**. Use the seeded DB where a view exists (`v_obligations`, `v_contract_terms`, report SQL over views), else static data from `prototype/data.js`. Every other action shows a toast "Simulated — not part of this slice". No AI calls, no writes.
**Done when:** each screen matches the prototype by eye (Playwright screenshots); report r1 shows HR SAR 6.24M as largest and SAR 22.04M committed (from the DB, not hard-coded); every simulated action shows the toast; no call to the Anthropic API from these screens.

### T12 ★ — Renewal brief (Assistant, brief only)
Build: `gateway.ts` per 05 §0 if not built yet (tool-forced output, zod, retries, daily budget, `llm_calls`), `/api/brief/:id` with cite check, Assistant panel showing the brief with numbered citation chips that open their clause in the viewer, Send (Simulated) and Copy. "Renewal brief" button in the viewer opens it. The free-chat box shows "Simulated in this slice".
**Done when:** "Renewal brief for Hayat Facilities" matches the prototype's sections and facts, every citation opens its clause; a forced fake citation in a unit test gets dropped; Flow A works end to end (`flow-a.spec.ts`); with the API key unset the brief shows "AI unavailable" gracefully.

### T13 — Simulated (inside T11)


### T14 — Simulated (inside T11)


### T15 — Cut
Agents and Integrations are Simulated inside T11.


### T16 — Hardening (trimmed)
Build: rate limits on `/api/uploads` and `/api/brief`; daily budget handling; error envelope on every API route; empty states and Reset demo data for Contracts and Renewals; loading states; 404 page; block Delete on seeded contracts in production (toast "Use Reset demo data") so reviewers can't break the demo.
**Done when:** hitting a limit shows the friendly message; with `ANTHROPIC_API_KEY` unset, Contracts, Renewals and all simulated screens still work, and Upload/brief show "AI unavailable" gracefully.

### T17 — Deploy, README, E2E
Build: Vercel project linked to GitHub, env vars set by the person in Vercel (list them in README), Supabase production database migrated and seeded, Playwright flows A (with brief), B and live upload against the deployed URL; Flow C walked through the simulated AI reports screen, README (what it is, the 3 flows, what is built vs Simulated, run steps, architecture picture, "Left out, and why", AI tools used, data note), final BUILD-LOG entry.
**Done when:** the deployed link runs flows A, B and upload, and Flow C shows report r1; README run steps work on a clean clone.
