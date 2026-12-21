# Run report — unattended build run (T7, T10, T12, T11, T16, T17)

## Final summary (21 Dec 2026)

**All six tasks done, none blocked.** Every task's commit is on origin/main, and after each one the coordinator re-ran `typecheck`, `lint`, `test` and `build` (all pass; 252 unit tests at the end).

**What works on https://mohla-three.vercel.app**
- **Flow A** (legal counsel): Contracts → Hayat → resolve the 90/60 notice conflict (Arabic prevails) → Verified, opt-out stays 31 Dec 2026 → Renewal brief with numbered citations that open their clauses. Brief facts are computed in code; Claude writes only the Suggested ask, and the cite check drops any citation not in its context.
- **Flow B** (procurement): Renewals summary names Hayat as most urgent → timeline decision-window bar → event drawer → add a reminder rule (sending simulated).
- **Live upload**: the 3 demo files end as Gulf Print "Ready: 20 values found" (new vendor), Hayat Amendment 2 "Ready: grouped with Hayat Facilities Services" (effective 2026-12-01, signed 2026-11-01, with quotes), Dammam scan "Needs review: Page 3 is hard to read". OCR and `@napi-rs/canvas` work on Vercel.
- **Flow C (simulated)**: AI reports r1 is computed from the database: SAR 22.04M committed, HR SAR 6.24M largest. Quick Search, Saved searches, Obligations, Vendors, Agents, Knowledge base and Integrations are read-only; their other actions show "Simulated — not part of this slice".
- **Hardening**: hourly rate limits on upload and brief, error envelope on every route, 404/loading/error pages, seeded contracts can't be deleted in production. Without an API key, everything except AI shows "AI unavailable".

**Total AI spend: $0.6684** (68 calls in `llm_calls`), of which $0.6569 in this run. By task: T7 $0.32, T10 $0, T12 $0.02, T11 $0, T16 $0, T17 $0.32. The $3 stop was never close.

**Your to-do list**
- Nothing is required to run the demo. Production holds the sample portfolio.
- Optional: set `RATE_LIMIT_UPLOADS_PER_HOUR` (default 10) and `RATE_LIMIT_ASKS_PER_HOUR` (default 30) in Vercel to change the limits.
- Optional: compare `tests/screens/*-proto.png` with `*-app.png` (untracked) by eye.
- Know: Retry in Pending review and each Renewal brief click call Claude for real (~$0.05–0.10 per retried file, ~$0.005 per brief).
- Know: `npm run db:reset` drops every table, `llm_calls` included; use `npm run db:seed` or Reset demo data to keep the spend history.
- Know: run deployed e2e specs one at a time (they share one database) and reset demo data afterwards.
- Not done (stretch): T8 evals; `npm run eval` is still a stub, and the README says so under "Left out". Classify gave the Dammam lease different labels across runs, which is a good first eval case.
- Review the spec deviations recorded in `docs/DECISIONS.md` (prototype chosen over spec wording in a few places, e.g. "Contract ends" vs "Expiry", Generate example question).

---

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

## T17 — Deploy, README, E2E ✅

- **Commits:** `5a722e8` fix(classify) classify@2, `6a354c1` docs (README, final BUILD-LOG entry). On origin/main.
- **Coordinator verification:** typecheck, lint, test (252/252), build pass. Live `/`, `/contracts`, `/renewals`, `/reports` return 200; `/api/contracts` returns 11 items (sample portfolio restored); the live reports page shows SAR 22.04M and 6.24M.
- **Done-when (deployed URL):**
  - Flow A with live brief ✅ (second run; the first failed only because it ran in parallel with Flow B on the shared DB)
  - Flow B ✅
  - Live 3-file upload ✅ (second run, after the classify fix)
  - Flow C on the simulated AI reports screen: r1 shows SAR 22.04M, HR SAR 6.24M largest ✅
  - README run steps work on a clean clone (npm ci, typecheck, build, samples, 252 unit tests; no env file copied) ✅
- **Bug found and fixed:** the first deployed upload rejected the Dammam scan as "doesn't look like a contract". Haiku returned `not_a_contract` (0.6) because the lease has blank signature blocks. `classify@2` reserves `not_a_contract` for text that isn't an agreement; the scan now classifies as `other` (0.85).
- **Tests:** 252 unit. Full local e2e 39 passed + 1 skipped (live AI).
- **Spend:** $0.3211, more than one live run per check: 2 deployed Flow A runs, 2 deployed uploads, 5 diagnostic classify calls (recorded in BUILD-LOG). Running total **$0.6684**.
- **Decisions:** fix classify in the prompt, not with a code threshold; deployed runs never delete seeded contracts, demo reset afterwards; README run steps add `npm run samples` before `db:seed` (`samples/out/` is gitignored).
- **For the person:** nothing required. Run deployed specs one at a time (they share one DB) and reset demo data afterwards.
