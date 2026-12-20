# Mohla — instructions for the coding agent

Mohla is a post-signature contract intelligence product for Saudi organizations. It reads signed contracts (Arabic, English, bilingual, scanned) and turns them into dates, obligations, playbook checks and cited answers for three users: legal counsel, procurement manager, CFO.

This repository is being built as a **real first slice** of the product for a product-assessment submission. Build what the specs mark **Build**, simulate what they mark **Simulated**, and do not build what they mark **Later**.

## Read before any task

1. `docs/06-BUILD-PLAN.md` — the ordered tasks. Do **one task per session**, in order, unless told otherwise.
2. The spec files the task names. The full set:
   - `docs/01-PRODUCT-SPEC.md` — users, the three demo flows, every screen and its acceptance criteria
   - `docs/02-ARCHITECTURE.md` — components, what is Build / Simulated / Later, folder layout, request flows
   - `docs/03-DATA-MODEL.md` and `db/schema.sql` — the database
   - `docs/04-API.md` — every endpoint
   - `docs/05-AI-PIPELINES.md` — every AI step: model, prompt, JSON schema, the code checks around it
   - `docs/07-SAMPLE-DATA.md` — the 11 sample contracts and how to generate them
   - `docs/08-DESIGN.md` — how to port the prototype UI
3. `prototype/` — the approved clickable prototype (`index.html`, `app.js`, `data.js`). It is the **reference for every screen, label, empty state and interaction**. Open `prototype/index.html` in a browser to see it. Match it; don't redesign it.

## Stack (fixed — don't swap without asking)

- Next.js (App Router) + TypeScript, strict mode. Node LTS.
- Postgres on Supabase; Drizzle ORM with `postgres` driver; migrations generated from `db/schema.sql`'s design. `DATABASE_URL` is Supabase's transaction pooler (port 6543): create the client with `prepare: false`. Supabase project is in Frankfurt; deploy Vercel functions to `fra1`.
- Server-side Supabase access (Storage) uses `@supabase/supabase-js` with the secret key. No Supabase Auth, no `@supabase/ssr`, no middleware in this slice.
- Supabase Storage for contract files (server-side only, service-role key never reaches the browser).
- `@anthropic-ai/sdk` for Claude. Every model call goes through `src/lib/ai/gateway.ts` — never call the SDK anywhere else.
- `unpdf` for PDF text layers, `mammoth` for .docx, `pdfjs-dist` to render PDFs in the viewer.
- `zod` for every API input and every AI output.
- Styling: the prototype's CSS ported as global CSS (see `docs/08-DESIGN.md`). No Tailwind, no component library.
- Tests: Vitest for logic, Playwright for the three demo flows.
- Hosting: Vercel (app) + Supabase (database, storage).

## Rules that matter most

- **AI reads; code decides.** Dates (opt-out, decision windows), playbook checks, quote checks, citation checks and report numbers are plain TypeScript. Claude only extracts, classifies, plans queries and writes answers. See `docs/05-AI-PIPELINES.md`.
- **Every AI value carries its source**: clause id, exact quote, page, confidence, trust status. No value without a source reaches the UI.
- **Every AI output is validated with zod.** Invalid output → retry once → mark the item `needs_review` or show the "not found" state. Never crash a page on bad AI output.
- **Answers cite only what they were given.** The cite check removes any citation that wasn't in the context.
- **The demo must work with no AI.** Seed data holds fully extracted contracts. Live upload is extra.
- **Demo date**: all date logic uses `getToday()` from `src/lib/dates/today.ts`, which reads `DEMO_TODAY` (default `2026-12-20`). Never call `new Date()` for business logic.
- **Secrets**: never read, print or write `.env`, `.env.local` or any real key. Add new variables to `.env.example` only, with a comment. The person fills `.env.local` by hand.
- **Org scoping**: every table has `org_id`; every query filters by it, even though there is one demo org.
- **Money** is SAR, stored as numeric, shown like the prototype (`SAR 2.4M`). **Dates** shown like the prototype (`31 Dec 2026`).
- **Arabic**: store and render Arabic text as-is (RTL inside `dir="rtl"` spans), never transliterate.
- Keep files small and named by feature. Prefer server components and route handlers; client components only where there's interaction.

## How to work

- Start each task by restating its "Done when" checks from `docs/06-BUILD-PLAN.md`, then build, then run the checks yourself.
- Run `npm run typecheck`, `npm run lint` and `npm test` before saying a task is done.
- Commit after each working step with a clear message (`feat(contracts): …`). Never force-push. Never rewrite history.
- Append one entry per task to `docs/BUILD-LOG.md`: date, task, what was built, what the AI (you) got wrong and how it was fixed, time spent. The assessment grades this log.
- If a spec is ambiguous, pick the option that matches the prototype, note it in `docs/DECISIONS.md`, and continue. Stop and ask only if a choice can't be undone (deleting data, changing the stack, spending money).
- Do not add features, screens or dependencies that the specs don't call for.

## Deployment (already set up — don't redo it)

- Vercel project `mohla` is linked to GitHub `ahmed-salama22/muhla`. **Every push to `main` deploys to production automatically**: https://mohla-three.vercel.app. Other branches get preview URLs.
- Vercel function region is Frankfurt (`fra1`), set in the dashboard. All 12 variables from `.env.example` are set in Vercel for Production and Preview.
- So: never run `vercel` deploy commands (they're blocked). To deploy, commit and push. After a push that changes behavior, check the live URL loads.
- Code must build on Vercel: no reliance on local-only files, no writes to the filesystem outside `/tmp` at runtime, long routes set `export const maxDuration`.
- The production database is the same Supabase project as local development in this slice.

## Commands (create these in T0)

- `npm run dev` — local app
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run e2e`
- `npm run db:migrate`, `npm run db:seed`, `npm run db:reset` (drop, migrate, seed)
- `npm run samples` — generate the sample contract PDFs (T3)
- `npm run eval` — run extraction on the samples and write `docs/evals/accuracy.md` (T6)
