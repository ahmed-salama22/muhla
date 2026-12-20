# Mohla starter package — read me first

This folder is everything Claude Code needs to build Mohla. Put its contents in the root of your project folder (`mohla/`) and commit them before the first task.

## What's inside

| Path | For |
|---|---|
| `CLAUDE.md` | Instructions Claude Code loads automatically in every session |
| `docs/01-PRODUCT-SPEC.md` | Users, the 3 demo flows, every screen and its acceptance checks |
| `docs/02-ARCHITECTURE.md` | Components (Build / Simulated / Later), request flows, folder layout |
| `docs/03-DATA-MODEL.md` + `db/schema.sql` | Database (schema tested on PostgreSQL 16) and the field registry |
| `docs/04-API.md` | Every endpoint |
| `docs/05-AI-PIPELINES.md` | Every AI step: model, prompt, output schema, the code checks after it, dates engine, evals |
| `docs/06-BUILD-PLAN.md` | 18 tasks (T0–T17) in order, each with "Done when" checks |
| `docs/07-SAMPLE-DATA.md` + `samples/expected.json` | The 11 sample contracts and their expected values (from your prototype) |
| `docs/08-DESIGN.md` | How to port the prototype UI without redesigning it |
| `prototype/` | Your approved prototype, latest version (open `prototype/index.html`) |
| `.claude/settings.json` | Permission rules so Claude Code stops asking for routine commands |
| `.env.example`, `.gitignore` | Environment variables to fill; files git must ignore |
| `docs/BUILD-LOG.md`, `docs/DECISIONS.md` | Logs the agent fills in as it works (the assessment grades the build process) |

If your repository already has a `.gitignore`, merge the lines from this one into it.

## One-time setup (about 20 minutes)

1. **Copy** this folder's contents into your project root and commit: `git add . && git commit -m "Add specs and prototype"`.
2. **Accounts:**
   - **Supabase:** new project. Copy the database URL, project URL and service-role key. Create a Storage bucket named `contracts` (private).
   - **Anthropic Console:** create an API key for the product, and set a monthly spend limit there.
   - **Vercel:** sign in with GitHub; you'll link the repository in T17.
3. **Create `.env.local` yourself** from `.env.example` and paste the keys. Claude Code is blocked from reading this file on purpose.
4. **Fill in model prices** when the agent creates `src/lib/ai/prices.ts` in T6. Take them from Anthropic's pricing page; the cost log uses them.

## Stop the "allow" prompts

- **Auto mode:** your Claude Code panel already shows **Auto** at the bottom right, so leave it on. In auto mode a safety check reviews actions instead of asking you, and only blocks risky ones (force push, `rm -rf`, piping downloads into a shell).
- **Allow rules:** `.claude/settings.json` adds rules so routine commands run without even that check: npm/npx/node, normal git commands, Supabase CLI, psql and localhost curl.
  - Claude Code applies a project's allow rules only after you trust the folder. Accept the **"Trust this folder in Claude Code?"** dialog the first time.
- **Deny rules** in the same file block:
  - reading your `.env` files,
  - force pushes and `git reset --hard`,
  - production deploys from the agent.
- **If it still asks:**
  - Auto mode falls back to asking after several blocked actions in a row. Read what it wanted to do before approving.
  - To pre-approve another command for good, answer "Yes, and don't ask again", or run `/permissions` to see and edit all rules.
- **Don't use "bypass permissions" mode on your Mac.** Anthropic's docs say to use it only in isolated containers or virtual machines.

## Which model

| Use | Model | Effort |
|---|---|---|
| Claude Code, data and AI tasks (★ in the build plan) | Opus 5.5 | High |
| Claude Code, UI and page tasks | Opus 5.5 | Medium |
| Inside the product: classify, search understanding | `claude-haiku-5-5` | — |
| Inside the product: OCR, extraction, answers, plans | `claude-sonnet-5-5` | — |

Opus 5.5 is what your panel shows, and it's the right default. If evals (T8) show extraction misses on hard fields, switch only the `extract` step to `claude-opus-5-5` with one environment variable.

## How to run each task

Start a **new conversation** for each task, so its context stays clean. Paste this, changing the task number:

```
Read CLAUDE.md, then do task T0 from docs/06-BUILD-PLAN.md.
Read only the spec sections that task lists. Before you start, restate its "Done when" checks.
Build it, run every check yourself, fix what fails, then commit and add a BUILD-LOG entry.
Stop after this task and tell me: what you built, check results, anything I need to do by hand.
```

- **First task:** for T0, use plan mode (the mode selector at the bottom of the panel) so you approve the project structure before files are written. Switch back to Auto for the build.
- **Review after each task:**
  - Open the page next to `prototype/index.html`.
  - Run the checks yourself if you like.
  - Read the BUILD-LOG entry.
  - If something's off, say what in that same conversation before moving to the next task.

## What you do by hand

- Fill `.env.local` and the model prices.
- Accept the folder-trust dialog.
- Approve anything Auto mode escalates.
- Add the environment variables in Vercel (T17).
- Make the repository public or invite the reviewers when you submit.
