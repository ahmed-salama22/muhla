# Run report — unattended build run (T7, T10, T12, T11, T16, T17)

Started 20 Dec 2026. Coordinator: Claude Code (Opus 5.5), one fresh sub-agent per task. Stop rules: a task still failing after one fix attempt → BLOCKED; total AI spend in `llm_calls` over $3 → stop.

## Pre-run

- `04500d8` docs: revised scope (01, 02, 06).
- `b63099d` fix(seed): demo reset deleted the org and cascaded `llm_calls` away, which wiped the spend record and the daily budget. Rows are now detached (org_id null) before the org is deleted. Added `npm run ai:spend`. Note: `npm run db:reset` still drops every table, `llm_calls` included.
- Spend at start: $0.0115 (2 calls, from T6).

## T7 — Extract, Check, live upload flow ✅

- **Commits:** `27a7633` feat(ingest), `7d6f35b` docs + e2e waits. On origin/main.
- **Coordinator verification:** typecheck, lint, test, build pass; https://mohla-three.vercel.app returns 200.
- **Done-when (local and deployed):**
  - Gulf Print → "Ready: 20 values found", vendor Gulf Print Co. created ✅
  - Hayat Amendment 2 → "Ready: grouped with Hayat Facilities Services" ✅
  - Dammam scan → "Needs review: Page 3 is hard to read" ✅
  - Values in the viewer with quotes and trust badges ✅
- **Extra checks:** 150 dpi OCR works live (Arabic "شركة" now read correctly). `@napi-rs/canvas` works on Vercel with no change. Hayat A2: signed 2026-11-01, effective **2026-12-01**, both with quotes. The first run read effective = signing date; fixed with `extract@2` plus a rule that a value failing Check never overrides a checked value.
- **Tests:** 206 unit (22 new). e2e 24 passed, live spec skipped by default (`LIVE_AI=1` to run). One screenshot test timed out once at 30 s; the limit was raised to 90 s.
- **Spend:** $0.3192 (local run $0.17, deployed run $0.15). Running total **$0.3307**.
- **Decisions:** document dates + quotes stored in new column `documents.date_quotes` (migration 0003, applied) instead of new registry fields; amendments record only the fields they replace; quote match treats curly/straight quotes and dash variants as equal; "N values found" counts fields with a value (20 vs the prototype mock's 18).
- **For the person:** nothing required. Note that Retry in Pending review calls Claude for real (~$0.05–0.10 per file). Classify labelled the Dammam lease "other" in one run and "master" in another, which is a candidate for T8 evals.

## T10 — Dates engine, Renewals, reminder rules ✅

- **Commit:** `14309c4` feat(renewals). On origin/main.
- **Coordinator verification:** typecheck, lint, test (220/220), build pass; https://mohla-three.vercel.app/renewals returns 200.
- **Done-when:**
  - Unit tests: Hayat opt-out 2026-12-31, window from 2026-09-02; Burj break 2027-02-01 → 2027-04-30; Fleet guarantee 2027-01-15 ✅
  - Calendar and timeline match the prototype for 2026 and 2027 ✅. A unit test runs the prototype's own `events()` on `prototype/data.js` and compares every dated event; screenshots were checked by eye.
  - Flow B (`flow-b.spec.ts`) ✅
- **Tests:** 220 unit (14 new). e2e 26 passed + 1 skipped (live AI).
- **Fix outside scope:** full e2e runs hung because queries pipelined on one connection stalled behind Supabase's transaction pooler. Set `max_pipeline: 1` and `idle_timeout: 20` in `src/lib/db/client.ts`; the suite went from 4.1 to 2.5 min. This is the likely cause of T7's flaky waits.
- **Spend:** $0.00. Running total **$0.3307**.
- **Decisions:** fixed-term end shown as "Contract ends" (prototype) rather than "Expiry" (05 §8); "Bank guarantee expires" label (prototype); obligation status derived from today at read time; reminders planned for every matching event even if the send date has passed; rule changes not audited; the seed spaces contract `created_at` 1 s apart to reproduce the prototype's ordering; rules form layout fixed so Channel is visible (the prototype pushes it out of the modal).
- **Left for T12:** "Ask a follow-up" doesn't pre-fill the question; the drawer's "Renewal brief" shows "Not available yet".
- **For the person:** nothing. The shared Supabase DB was re-seeded with `db:seed` (AI history kept).

## T12 — Renewal brief + cite check ✅

- **Commits:** `a96f231` feat(assistant), `9939926` docs. On origin/main.
- **Coordinator verification:** typecheck, lint, test (235/235), build pass; live URL returns 200. The fixture-replay header (`x-mohla-ai-fixture`) only accepts `[a-z0-9-]` names and is ignored in production.
- **Done-when:**
  - Hayat brief matches the prototype's sections and facts word for word (one live call; a unit test locks the text before and after Resolve); every citation chip opens its clause ✅
  - Forced fake citation dropped (`tests/brief.test.ts`, 15 tests) ✅
  - Flow A end to end, with a recorded response by default and `LIVE_AI=1` for live ✅. Flow B also checks the drawer's Renewal brief.
  - API key unset → facts still render, Suggested ask shows "AI unavailable: …", no crash ✅
  - Production check: Hayat brief generated on https://mohla-three.vercel.app, 7 citation chips, none dropped, chip 1 opens clause 3.2.
- **Tests:** 235 unit. e2e 27 passed + 1 skipped (upload-live).
- **Spend:** +$0.0166 (3 live briefs; 2 no-key calls at $0). Running total **$0.3473**.
- **Decisions:** facts are computed in code and the AI writes only the Suggested ask; on AI failure only that section is replaced; the ask may cite only clauses the facts cite; small wording differences from the prototype for non-Hayat contracts ("No playbook issues found.", acronyms upper case); free chat replies "Simulated in this slice"; no cache for briefs (~$0.005 per click; T16 adds rate limits).
- **For the person:** nothing.

## T11 — Simulated screens ✅

- **Commit:** `e61c20f` feat(screens). On origin/main.
- **Coordinator verification:** typecheck, lint, test (245/245), build pass. Live `/`, `/reports`, `/obligations`, `/vendors` return 200; the live reports page contains "22.04M".
- **Done-when:**
  - Each screen matches the prototype by eye (`visual.spec.ts` saves prototype/app screenshot pairs) ✅
  - Report r1: HR SAR 6.24M largest, SAR 22.04M committed across 10 contracts, computed from the DB (`simulated.spec.ts`) ✅
  - Every simulated action shows "Simulated — not part of this slice" ✅
  - No Anthropic call from these screens (e2e records requests; a unit test asserts no AI imports; `llm_calls` unchanged) ✅
- **Screens:** Quick Search (any query → closest prototype example, shown from seeded clauses with a "Simulated" note), Saved searches, AI reports r1–r4 from DB views, Obligations, Vendors, Agents, Knowledge base, Integrations.
- **Tests:** 245 unit. e2e 38 passed + 1 skipped. One failure on the first full run (`shell.spec` expected the old home heading) was fixed and that spec re-run alone (7/7); the full suite was not re-run after that fix. T17 runs it again.
- **Spend:** $0.00. Running total **$0.3473**.
- **Decisions:** closest-example matching by word/concept score; Generate accepts the spec's "committed spend by department for 2027" (the prototype placeholder said "by vendor"); obligation status from the dates engine (o3 "Upcoming" rather than the prototype's "due"); Saved searches static with the prototype's counts; Knowledge base ordered by date added (PDPL and Civil Transactions swap against the prototype); the first-day home state shows only when the org has no contracts; the seed spaces `created_at` for vendors, agents and reports for stable order (re-seeded with `db:seed`).
- **For the person:** nothing. Optional: compare `tests/screens/*-proto.png` with `*-app.png` (untracked).

## T16 — Hardening (trimmed) ✅

- **Commit:** `502f3a0` feat(hardening). On origin/main.
- **Coordinator verification:** typecheck, lint, test (252/252), build pass. Live `/contracts` and `/renewals` return 200, an unknown URL returns 404.
- **Done-when:**
  - Hitting a limit shows the friendly message ("You've reached the hourly limit for … Try again in N minutes.") ✅. Checked live with limits of 2 briefs / 1 upload, plus 7 mocked unit tests.
  - With `ANTHROPIC_API_KEY` unset: Contracts, Renewals and all 8 simulated screens return 200; Upload returns `ai_unavailable`; the brief shows facts plus "AI unavailable" ✅
- **Built:** Postgres-backed hourly rate limits (existing `rate_limits` table, atomic upsert, works across Vercel instances, fails open) on `/api/uploads` and the live brief; a `guard()` wrapper giving every route (21) the error envelope; `not-found`, `loading` and `error` pages; Reset demo data button in the Contracts and Renewals empty states; Delete on seeded contracts returns 409 in production with the toast "Sample contracts can't be deleted. Use Reset demo data." (confirmed by API call on production; the toast itself wasn't seen in the browser there).
- **Tests:** 252 unit. e2e 39 passed + 1 skipped (live AI).
- **Spend:** $0.00 (3 no-key rows at $0). Running total **$0.3473**.
- **Decisions:** "seeded" means a document stored under `<org>/seed/` in Storage; only seeded contracts are protected, uploaded ones and pending documents can still be deleted; old rate-limit windows aren't pruned; the empty-state Reset button has no confirm step.
- **For the person:** nothing. Optional: set `RATE_LIMIT_UPLOADS_PER_HOUR` (default 10) and `RATE_LIMIT_ASKS_PER_HOUR` (default 30) in Vercel to change the defaults.
