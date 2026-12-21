# Mohla

Mohla is post-signature contract intelligence for Saudi organizations. It reads signed contracts (Arabic, English, bilingual, scanned) and turns them into dates, obligations, playbook checks and cited answers for three people: legal counsel, the procurement manager and the CFO.

This repository is a real first slice built for a product assessment. The demo organization is Al-Mada Group, with 11 sample contracts.

- Live demo: https://mohla-three.vercel.app (every push to `main` deploys it)
- Specs: `docs/01` to `docs/08`. Build plan: `docs/06-BUILD-PLAN.md`. How it was built, and what the AI got wrong: `docs/BUILD-LOG.md`. Choices made along the way: `docs/DECISIONS.md`.

## The demo flows

Switch user with **View as** in the user menu (Reem legal, Fahad procurement, Khalid CFO). **Reset demo data** in the same menu restores the sample portfolio.

- **Flow A, legal: a conflict, then a brief.** Contracts, open Hayat Facilities. The notice period shows a conflict (90 days Arabic, 60 days English). Click it and the clause highlights in both languages. Resolve with Arabic prevailing, then open the Renewal brief in the Assistant.
- **Flow B, procurement: deadlines and reminders.** Renewals names Hayat as most urgent. The timeline shows the decision window ending at the opt-out date. Open the event drawer, add a reminder rule.
- **Flow C, CFO: a question becomes a report. Simulated.** AI reports, saved report r1 (committed spend by department for 2027). The numbers (SAR 22.04M committed, HR SAR 6.24M the largest) are computed from the database; Generate and Export are scripted.
- **Live upload.** Upload the three files from `samples/out/upload-demo/` (run `npm run samples` first). Each is read, classified, extracted and checked live with Claude: Gulf Print becomes a new vendor, Hayat Amendment 2 joins the Hayat family, and the Dammam scan lands in Needs review.

## Built, Simulated, Later

| Status        | What                                                                                                                                                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Built**     | Contracts table, Pending review, PDF viewer with clause highlighting and an Arabic-aware text panel for scans; extracted values with source quote, page, confidence and trust badge; Verify, Edit, Resolve conflict with an audit trail          |
| **Built**     | Live upload pipeline: Read (text layer or Claude OCR), Segment, Classify, Extract, Check (dates, playbook, quote and citation checks in code)                                                                                                    |
| **Built**     | Renewals: dates engine, 90-day summary, calendar, timeline, event drawer, reminder rules                                                                                                                                                         |
| **Built**     | Renewal brief in the Assistant: facts computed in code, one Claude call for the suggested ask, citations checked against what it was given                                                                                                       |
| **Built**     | Demo reset, org scoping on every query, hourly rate limits, daily AI budget, error envelope, 404 and error pages                                                                                                                                 |
| **Simulated** | Quick Search, Saved searches, AI reports, Obligations, Vendors, Agents, Knowledge base, Integrations. The screens match the prototype and read the seeded database where a view exists; actions show a "Simulated" toast. No AI calls, no writes |
| **Simulated** | Free-chat Assistant questions (scripted), reminder delivery (rules are stored, nothing is sent), integrations                                                                                                                                    |
| **Later**     | Public API and MCP, SSO and roles, vector search and reranking, job queue and scheduler, Drive/OneDrive/Slack/Teams/Gmail connectors, Saudi-region hosting and monitoring                                                                        |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js pages: prototype UI as global CSS]
    PDF[pdf.js viewer]
  end
  subgraph Vercel fra1
    RH[Route handlers + zod]
    ING[Ingest pipeline: read, segment, classify, extract, check]
    CODE[Code decides: dates engine, playbook checks, quote and citation checks, report numbers]
    GW[AI gateway: the only Claude caller]
  end
  subgraph Supabase Frankfurt
    PG[(Postgres: contracts, fields, events, llm_calls)]
    ST[(Storage: contract files)]
  end
  CL[Claude API: Haiku classify, Sonnet OCR + extract + brief]

  UI --> RH
  PDF --> RH
  RH --> ING --> GW --> CL
  ING --> CODE --> PG
  RH --> CODE
  ING --> ST
  RH --> PG
```

Rule of the design: **AI reads, code decides.** Claude extracts, classifies and writes. Dates, playbook checks, quote checks, citation checks and report numbers are plain TypeScript. Every AI value carries its clause, exact quote, page, confidence and trust status, and every AI output is validated with zod (invalid output is retried once, then marked `needs_review`). The seeded demo works with no AI at all.

Stack: Next.js (App Router) and TypeScript strict, Postgres on Supabase with Drizzle, Supabase Storage, `@anthropic-ai/sdk`, `unpdf`, `mammoth`, `pdfjs-dist`, `zod`, Vitest and Playwright. Folder layout is in `docs/02-ARCHITECTURE.md`.

## Run it on a clean clone

Needs Node 22 or newer, a Supabase project (Postgres plus a private Storage bucket named `contracts`) and an Anthropic API key. The key is only needed for live upload and the brief's suggested ask.

```bash
git clone https://github.com/ahmed-salama22/muhla.git mohla && cd mohla
npm ci
cp .env.example .env.local     # then fill it in by hand (variables below)
npm run db:migrate             # create tables and views
npm run samples                # generate the sample PDFs into samples/out/ (not committed)
npm run db:seed                # load the 11 sample contracts, no AI calls
npm run dev                    # http://localhost:3000
```

Checks: `npm run typecheck`, `npm run lint`, `npm test` (unit tests, never call the real API), `npm run build`.
End-to-end (needs `npx playwright install chromium` once): `npm run e2e` starts its own dev server on port 3100 and uses the seeded database. Flow A's brief uses a recorded response by default.

Other scripts: `npm run db:reset` (drops everything including `llm_calls`, migrates, seeds), `npm run db:seed:check` (verifies the seeded values against `samples/expected.json`), `npm run ai:spend` (read-only AI spend per step from `llm_calls`).

Live checks against the deployed app cost money (a few cents for Flow A's brief, about 15 to 20 cents for the three-file upload):

```bash
E2E_BASE_URL=https://mohla-three.vercel.app LIVE_AI=1 npx playwright test flow-a
E2E_BASE_URL=https://mohla-three.vercel.app npx playwright test flow-b simulated
E2E_BASE_URL=https://mohla-three.vercel.app LIVE_AI=1 npx playwright test upload-live
```

Run these one at a time: they share one database. Afterwards reset the demo data (user menu, or `POST /api/demo/reset` with `{"mode":"sample"}`).

## Deploy (Vercel)

The Vercel project is linked to the GitHub repository; every push to `main` deploys to production, other branches get preview URLs. Set the function region to Frankfurt (`fra1`, next to the Supabase project) in the Vercel dashboard. Production and local development share one Supabase project in this slice, so seeded contracts cannot be deleted in production (the API answers 409).

Environment variables to set in Vercel (Production and Preview). Names only, values come from your Supabase and Anthropic consoles:

| Variable                      | Purpose                                                 |
| ----------------------------- | ------------------------------------------------------- |
| `DATABASE_URL`                | Supabase transaction pooler string (port 6543)          |
| `SUPABASE_URL`                | Supabase project URL                                    |
| `SUPABASE_SERVICE_ROLE_KEY`   | Supabase secret key, server only                        |
| `SUPABASE_BUCKET`             | Storage bucket for contract files (`contracts`)         |
| `ANTHROPIC_API_KEY`           | Claude API key                                          |
| `MODEL_FAST`                  | Classify model (`claude-haiku-5-5`)                     |
| `MODEL_SMART`                 | OCR, extract and brief model (`claude-sonnet-5-5`)      |
| `DAILY_AI_BUDGET_USD`         | AI calls stop for the day above this                    |
| `DEMO_TODAY`                  | The date all business logic uses, so the demo is stable |
| `DEMO_ORG_SLUG`               | Demo organization slug (`al-mada`)                      |
| `RATE_LIMIT_UPLOADS_PER_HOUR` | Hourly cap on uploads                                   |
| `RATE_LIMIT_ASKS_PER_HOUR`    | Hourly cap on live Assistant calls                      |

`AI_RECORD_DIR` in `.env.example` is for local development only; leave it unset in Vercel.

## Left out, and why

- **Login, roles, row-level security.** One demo organization and a "View as" switch. Every table carries `org_id` and every query filters by it, so adding auth later does not change the schema.
- **Vector search and reranking.** Postgres full-text search plus AI query understanding is enough for 11 contracts; Quick Search is Simulated in this slice.
- **Job queue and scheduler.** Upload steps run as separate requests the browser drives. Reminders are stored, never sent.
- **Real integrations** (Drive, OneDrive, Slack, Teams, Gmail, e-signature). They need customer credentials and approvals; the screen is there so the product shape is clear.
- **Public API and MCP.** Nothing external depends on the product yet.
- **Saudi-region hosting.** Frankfurt is used for the demo with invented contracts. Real customer data needs a Saudi region and a model provider chosen for PDPL; every model call already goes through one gateway module, so that switch is local.
- **Accuracy evals (`npm run eval`).** Stretch task T8, not done: extraction accuracy was checked on the 11 samples and the three live uploads, not measured at scale.
- **Free-chat questions and generating new reports.** Scripted. Real versions need a query planner and a SQL compiler with their own safety checks.

## AI tools used

- **Claude Code** (Opus 5.5 for data and AI tasks, one task per session) wrote the application from the specs in `docs/`. `docs/BUILD-LOG.md` records, per task, what it built and what it got wrong.
- **Claude in the product** goes through `src/lib/ai/gateway.ts` only: Haiku 5.5 for classify; Sonnet 5.5 for OCR of scanned pages, extraction and the brief's suggested ask. Each call is logged in `llm_calls` with tokens and cost.

## Data note

All sample data is synthetic. The company, vendors, people, contracts, amounts and registration numbers are invented, and each sample page says so in its footer. No real customer data is in this repository or the database.
