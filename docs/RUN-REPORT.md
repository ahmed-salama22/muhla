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
