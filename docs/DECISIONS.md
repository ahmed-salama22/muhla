# Decisions

Choices made where the specs were open. Newest first.

| Date | Decision | Why | Alternatives |
|---|---|---|---|
| 2026-12-20 | T0 installs only the tooling the task names (Next, React, TypeScript, ESLint, Prettier, Vitest, Playwright). Drizzle, postgres, zod, Anthropic SDK, unpdf, mammoth, pdfjs-dist and supabase-js are added in the tasks that first use them (T2, T3, T5, T6). | CLAUDE.md: no dependencies the current task doesn't call for; keeps each task's diff honest. | Install the whole stack up front. |
| 2026-12-20 | Pinned TypeScript 5.9 and ESLint 9 instead of the newest majors (TS 7, ESLint 10). | Next 16's type plugin and `eslint-config-next` target TS 5 / ESLint 9; newest majors risk tool breakage for no gain. | Latest majors. |
| 2026-12-20 | npm scripts for later tasks (`db:migrate`, `db:seed`, `db:reset`, `samples`, `eval`) exist now but run `scripts/todo.mjs`, which names the task that builds them and exits 1. | CLAUDE.md says to create the commands in T0; a failing stub can't be mistaken for a working one. | Leave them out until each task. |
| 2026-12-20 | `src/` folders from 02-ARCHITECTURE are created as each task adds files, not as empty placeholders now. Tests: `tests/*.test.ts` (Vitest), `tests/e2e/*.spec.ts` (Playwright). | Git doesn't track empty folders; the layout in 02 stays the target. 02 lists "tests/ … e2e/" without a precise path; nesting e2e under tests keeps one test root. | Top-level `e2e/`. |
| 2026-12-20 | Keep and commit `AGENTS.md`. | `next dev` (`next/dist/server/lib/generate-agent-files.js`) writes it and re-creates it if deleted. | Delete it each time. |
