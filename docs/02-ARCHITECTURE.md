# 02 · Architecture

One Next.js app (UI + API routes) on Vercel, one Postgres database and one file bucket on Supabase, Claude via the Anthropic API. No microservices, no queue, no Redis in this slice.

```
Browser (8 tabs, Assistant, viewer)
   │  fetch / streaming
Next.js API routes  ── auth stub (demo org + role), rate limits, zod validation, audit log
   │
Product services (src/lib/*)            AI pipelines (src/lib/ai, src/lib/ingest)
  contracts · dates · search · reports    ingestion: read → classify → extract → check
  playbook · obligations · vendors         ask: route → context → generate → cite check
  agents · kb · reminders                  search.understand · compare.plan · report.plan
   │                                              │
   │                                     LLM gateway (src/lib/ai/gateway.ts)
   │                                              │
Postgres (Supabase) + Storage           Anthropic API (Haiku, Sonnet)
```

## Components and status

| Layer | Component | Status | Notes |
|---|---|---|---|
| Clients | Web app | Build | Port of `prototype/` |
| Clients | Public API + MCP | Later | |
| API | Next.js route handlers | Build | One demo org; role from a cookie set by "View as" |
| API | Audit log | Build | Table `audit_log` |
| API | SSO, roles, row-level security | Later | Keep `org_id` on every table now |
| Services | Contracts (incl. upload), Dates engine, Renewal brief | Build | |
| Services | Quick Search, Saved searches, AI reports | Simulated | saved reports read real numbers from views |
| Services | Knowledge base, Obligations, Vendors, free-chat Assistant | Simulated | read-only screens, see 01 §4 scope note |
| Services | Agents | Simulated | |
| Services | Integrations | Simulated | |
| AI | Read (text layer / Claude OCR / docx) | Build (T6) | `src/lib/ingest/read.ts` |
| AI | Segment into clauses | Build (T6) | `src/lib/ingest/segment.ts` |
| AI | Classify (Haiku) | Build (T6) | |
| AI | Extract (Sonnet) | Build (T7) | |
| AI | Check (code) | Build (T7) | quote, conflict, confidence, playbook, amendments |
| AI | Chunk + embed, vector search, rerank | Later | Postgres full-text + AI query understanding instead |
| AI | Route (code rule) | Simulated | contract in scope → contract path, else portfolio path |
| AI | Generate (Sonnet) + cite check (code) | Build | |
| AI | Plan query (Sonnet) → compile SQL (code) → run | Simulated (saved reports run their SQL for real) | |
| AI | LLM gateway | Build (thin) | model per step, retries, timeouts, cost log, daily budget |
| AI | Evals | Stretch (T8) | `npm run eval` on the 11 samples |
| Workers | Upload processed step by step, client-driven | Build (T7) | no queue |
| Workers | Reminders | Simulated | rows created, never sent |
| Workers | Job queue + scheduler | Later | |
| Data | Postgres, Storage, report views, seed data | Build | |
| Data | pgvector, tuned Arabic full-text | Later | |
| External | Claude API | Build | |
| External | Drive, OneDrive, Slack, Teams, Gmail, Signit | Simulated / Later | |
| Ops | Vercel + Supabase, spend cap, rate limits | Build | |
| Ops | Monitoring, KSA hosting | Later | |

## Request flows

**Upload (client-driven steps, each request short):**
1. `POST /api/uploads` → creates `documents` row (status `uploaded`), returns a signed upload URL; browser uploads the file to Storage.
2. `POST /api/documents/:id/advance` → runs the **next** step and returns the new status. The client calls it until status is `ready`, `needs_review` or `failed`:
   `uploaded → reading → classifying → extracting → checking → ready | needs_review | failed`
3. After `checking`, the dates engine recomputes events for the contract.

Each step is idempotent: re-running a step replaces its own outputs. Set `export const maxDuration` on the advance route to the highest value the Vercel plan allows, and keep each step's work bounded (Extract runs per document, not per family). If Extract of one large document still risks the limit, split it into field groups (dates/renewal, money, risk, obligations) as separate advance steps.

**Ask (streaming):**
`POST /api/ask` `{question, contractId?}` → route rule → build context (contract family clauses, or portfolio field table) → gateway streams Sonnet output in a JSON tool call → cite check → stream answer + citations to the client.

**Quick Search:** `POST /api/search` → `search.understand` (Haiku, cached by normalized query) → SQL full-text + topic match → ranked rows.
**Compare:** `POST /api/compare` → `compare.plan` (Sonnet) → SQL on `v_contract_terms` → `playbook.check` → table.
**Report:** `POST /api/reports` → `report.plan` (Sonnet) → zod-validated spec → compiled SQL on report views → JSON dashboard → stored.

## Folder layout

```
src/
  app/
    (app)/layout.tsx            shell: nav, assistant panel, drawers host
    (app)/page.tsx              Quick Search home
    (app)/search/page.tsx       results (both modes)
    (app)/contracts/page.tsx
    (app)/documents/[id]/page.tsx   viewer (also openable as overlay)
    (app)/renewals/page.tsx
    (app)/obligations/page.tsx
    (app)/vendors/page.tsx
    (app)/reports/page.tsx
    (app)/agents/page.tsx
    (app)/knowledge/page.tsx
    (app)/saved/page.tsx
    (app)/integrations/page.tsx
    api/...                      see 04-API.md
  components/                    ported UI pieces (Badge, TrustBadge, Cite, Drawer, Modal, Table, Kpi, Bars, ...)
  lib/
    db/            schema.ts (Drizzle), client.ts, queries/*
    ai/            gateway.ts, prompts/*.ts (versioned), schemas/*.ts (zod), steps/*.ts
    ingest/        read.ts, segment.ts, classify.ts, extract.ts, check.ts, advance.ts
    dates/         today.ts, engine.ts (pure functions + recompute)
    playbook/      check.ts (pure)
    search/        understand.ts, fulltext.ts, rank.ts
    compare/       plan.ts, run.ts
    reports/       spec.ts (zod), compile.ts, run.ts
    ask/           route.ts, context.ts, cite-check.ts, brief.ts
    agents/        run-test.ts
    audit.ts, ratelimit.ts, money.ts, format.ts
scripts/
  make-samples/   generate the sample PDFs from samples/*.json
  eval.ts         run ingestion on samples, compare with expected, write docs/evals/accuracy.md
  seed.ts         load org, users, vendors, playbook, laws, agents, reports, and the extracted sample contracts
samples/          *.json source texts + expected values; generated PDFs go to samples/out/
db/schema.sql     reference DDL (Drizzle schema must match it)
tests/            vitest unit tests; e2e/ Playwright for flows A, B, C
```

## Environment variables (`.env.example`)

`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET=contracts`, `ANTHROPIC_API_KEY`, `MODEL_FAST=claude-haiku-5-5`, `MODEL_SMART=claude-sonnet-5-5`, `DAILY_AI_BUDGET_USD=5`, `DEMO_TODAY=2026-12-20`, `DEMO_ORG_SLUG=al-mada`, `RATE_LIMIT_UPLOADS_PER_HOUR=10`, `RATE_LIMIT_ASKS_PER_HOUR=30`.

## Data residency note (for the README)

The demo uses invented contracts and the Anthropic API directly. For real Saudi customer data, the database and files move to a Saudi region and the model provider/region is chosen for PDPL — that's in "Later". Every model call already goes through the gateway, so the switch is one module.
