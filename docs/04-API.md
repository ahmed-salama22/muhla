# 04 · API

Next.js route handlers under `src/app/api`. Rules for every endpoint:

- Input validated with zod; invalid → `400 {error:{code:'invalid_input', message, fields}}`.
- Org and user come from `getSession()` (demo org + role cookie set by "View as"). No endpoint takes `org_id` from the client.
- Error envelope everywhere: `{error:{code, message}}` with codes `invalid_input`, `not_found`, `rate_limited`, `ai_unavailable`, `budget_exceeded`, `conflict`, `internal`.
- AI endpoints check the rate limit and the daily AI budget first.
- Lists return `{items, total}`; no pagination needed at this size, but accept `limit` (default 200).
- Every write that changes contract data writes `audit_log`.

## Session and demo

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/session` | — | `{org, user, role}` |
| POST | `/api/session/role` | `{role: 'legal'|'procurement'|'executive'}` | sets cookie, `{user}` |
| POST | `/api/demo/reset` | `{mode: 'sample'|'empty'}` | re-seeds; `{ok}` (asks confirm in UI) |

## Contracts and documents

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/contracts` | `?q&type&department` | rows for the Contracts table incl. vendor, contact, value, end, autoRenew, status badge data, next key date, doc count |
| GET | `/api/contracts/:id` | — | contract + vendor + documents + current fields (grouped as the viewer) + obligations + events + last 5 audit entries |
| PATCH | `/api/contracts/:id` | `{title?, department?, owner_name?, owner_role?}` | contract |
| DELETE | `/api/contracts/:id` | — | `{ok}` (deletes documents, files, fields) |
| GET | `/api/documents?status=pending` | — | Pending review list (`needs_review`, `failed`) with `status_reason` |
| GET | `/api/documents/:id` | — | document + pages (text, words) + clauses + signed file URL (short-lived) |
| DELETE | `/api/documents/:id` | — | `{ok}` |
| POST | `/api/uploads` | `{files:[{name, mime, size}]}` | `[{documentId, uploadUrl}]` signed Storage URLs; enforces type/size/count limits |
| POST | `/api/documents/:id/advance` | — | runs the next pipeline step; `{status, step, reason?, contractId?, valuesFound?, groupedWith?}`. Idempotent. Client calls until terminal status |
| POST | `/api/documents/:id/retry` | — | resets to `uploaded`, clears outputs of failed steps |

## Fields, conflicts, audit

| Method | Path | Body | Effect |
|---|---|---|---|
| POST | `/api/fields/:id/verify` | — | trust → `verified`, `verified_by/at`; audit `field.verify`; recompute events |
| POST | `/api/fields/:id/edit` | `{value}` (typed by registry) | new `set_by='person'` row, old `is_current=false`; audit `field.edit`; recompute |
| POST | `/api/conflicts/:group/resolve` | `{prevails: 'ar'|'en', note?}` | winner → `verified`, loser `is_current=false`; audit `conflict.resolve`; recompute |

## Dates, renewals, reminders

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/events` | `?year&types=optout,expiry,...` | events with contract/vendor info for Calendar and Timeline |
| GET | `/api/renewals/summary` | `?days=90` | `{counts, valueAtStake, mostUrgent, conflictNote, chips[]}` — the summary card's inputs; the sentence is templated in the UI exactly as the prototype |
| GET/POST | `/api/reminder-rules` | POST `{days_before, event_kind, scope, notify, channel}` | rules; POST creates and regenerates simulated `reminders` |
| DELETE | `/api/reminder-rules/:id` | — | `{ok}` |

## Obligations, vendors

| Method | Path | Body / query | Returns |
|---|---|---|---|
| GET | `/api/obligations` | `?dir=all|ours|theirs&status&q` | rows + KPI counts |
| POST | `/api/obligations/:id/done` | — | marks done; audit |
| GET | `/api/vendors` | — | rows with contracts count, yearly value, share of category, next date, primary contact, flags |
| GET | `/api/vendors/:id` | — | drawer data |
| GET | `/api/vendors/export.csv` | `?vendorId` optional | CSV download (UTF-8 with BOM so Arabic opens in Excel) |

## Search, compare, saved

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/search` | `{q}` | `{understood:{concepts[], topics[], terms[]}, total, items:[{contract, document, clause:{id, no, heading, text, ar?}, score, hits[], meaningMatch}]}` (max 40) |
| POST | `/api/compare` | `{q}` | `{understood:{columns[], filter}, rows:[{contract, annual_value, cells:{[field]:{display, raw, clauseId, flag?}}}], flags}` |
| GET/POST | `/api/saved-searches` | POST `{kind, query}` | list / created (runs once to store count) |
| POST | `/api/saved-searches/:id/run` | — | re-runs; updates count and `last_run_at`; returns the results |
| DELETE | `/api/saved-searches/:id` | — | `{ok}` |

## Assistant

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/ask` | `{question, contractId?}` | **streamed** (SSE or ReadableStream) events: `route`, `delta` (answer text), `citations` (`[{n, clauseId, documentId, label}]`), `done` (`{found, dropped}`) |
| POST | `/api/brief/:contractId` | — | streamed like `/api/ask`, route `brief` |

Citation markers inside answer text are `[[n]]`; the UI turns them into chips.

## Reports

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/reports` | — | saved reports list |
| POST | `/api/reports` | `{question}` | plans + runs + stores; `{report, result}` or `{unsupported:true, message}` |
| POST | `/api/reports/:id/run` | — | re-runs the stored spec (no AI); `{result}` |
| DELETE | `/api/reports/:id` | — | `{ok}` |
| POST | `/api/reports/:id/export` | — | `{simulated:true}` (UI shows toast) |

`result` shape: `{kpis:[{label, value, hint}], panels:[{kind:'bars'|'table', title, rows, unit?}], sourceContractIds[]}` — enough to render every dashboard in `prototype/app.js dash()`.

## Agents, knowledge base, integrations

| Method | Path | Body | Returns |
|---|---|---|---|
| GET/POST | `/api/agents` | POST agent fields | list / created |
| PATCH/DELETE | `/api/agents/:id` | fields / — | updated / ok |
| POST | `/api/agents/:id/test` | — (or draft agent body for unsaved) | `{preview, action, recipient, sent:false}` |
| GET | `/api/kb/playbook` · PATCH `/api/kb/playbook/:id` | | rows / updated (re-runs playbook flags) |
| GET | `/api/kb/laws` · PATCH `/api/kb/laws/:id` `{used_by_ai}` | | |
| GET/POST | `/api/kb/documents` | multipart upload | list / created |
| GET | `/api/integrations` · POST `/api/integrations/:provider/connect` | | simulated toggle |
