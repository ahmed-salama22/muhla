# 01 · Product spec

**Reference:** `prototype/` is the approved UI. Every screen below exists there; match its layout, labels, empty states and interactions. This file says what each screen must *do* with real data, and what "done" means.

Status keys used everywhere: **Build** (real, working), **Simulated** (looks real in the UI, nothing leaves the app), **Later** (don't build).

---

## 1. Users and the demo org

One demo organization: **Al-Mada Group**. Three demo users, switched with a **"View as"** control in the user menu (no login in this slice):

| Role | Name | Lands on | Cares about |
|---|---|---|---|
| Legal counsel | Reem Al-Harbi | Quick Search | Clause wording, conflicts between Arabic and English, liability, termination, data protection |
| Procurement manager | Fahad Al-Qahtani | Quick Search | Renewal deadlines, price increases, vendor terms, reminders |
| CFO | Khalid Al-Saud | Quick Search | Committed spend, what renews if nobody acts, concentration, portfolio risk |

The role changes the suggested chips (Quick Search, Assistant) exactly as in `prototype/app.js` (`HOME_EX`, `HOME_CMP`, `SUG`). Data is the same for all three.

## 2. The three demo flows (the walkthrough follows these; they must never break)

**Flow A — Legal: a conflict, resolved, then a brief.**
Contracts → open Hayat Facilities → the master agreement opens in the viewer → the "Notice period" field shows **Conflict: 90 days (Arabic) · 60 days (English)** → click it, the clause highlights in both languages → "Resolve: Arabic prevails" → trust becomes Verified, the audit log records it, the opt-out date stays 31 Dec 2026 (marked Calculated) → "Renewal brief" opens in the Assistant with numbered citations, each opening its clause.

**Flow B — Procurement: deadlines and reminders.**
Renewals → the 90-day summary names Hayat as most urgent → Timeline view shows the decision window bar ending at the opt-out diamond → click → event drawer with dates, money, people, reminders → "Reminder rules" → add "60 days before opt-out deadline → contract owner → Slack" (saved; sending Simulated).

**Flow C — CFO: a portfolio question becomes a report.** *(Simulated: the screen and saved report r1 use real numbers from the database; generating is scripted.)*
AI reports → type "committed spend by department for 2027" → Generate → KPI tiles + bars computed from the database → "Run again" gives the same numbers → it appears under Saved reports → "Export to PowerPoint" (Simulated: toast).

Plus one live-AI moment for the demo: **Upload** a new contract (e.g. "Hayat Facilities – Amendment 2.pdf") → watch it read, classify, extract, check → it joins the Hayat family and its values appear with trust badges.

## 3. App shell — Build

Matches the prototype frame: dark left nav (collapsible), content area on `#F1F5F9`, white cards, right-side Assistant panel, drawers, modals, toasts.

Left nav, top to bottom (labels and icons exactly as `NAV` in `prototype/app.js`):
Quick Search · Contracts · Renewals · Obligations · Vendors · AI reports · Agents · Knowledge base · Saved searches — then at the bottom: Assistant (toggles the panel) · Integrations · the user block (initials, name, role · org).

Brand: text wordmark **Mohla** with a file-signature icon. No third-party logos.

Prototype controls panel: **remove** it. Keep only, in the user menu: **View as** (role) and **Reset demo data** (re-runs the seed; confirms first). The prototype's "AI answers: not in contracts" and "Upload result" toggles are replaced by real behavior.

First-day state: when the org has no contracts (after "Reset demo data → empty"), every page shows the prototype's empty state with the upload button.

---

## 4. Screens

> **Scope decision (20 Dec 2026, revised).** Built for real: **Contracts** (table, Pending review, viewer, verify/edit/resolve, **live upload**: Read → Classify → Extract → Check), **Renewals** (summary, calendar, timeline, event drawer, reminder rules; sending Simulated), and the **renewal brief** in the Assistant panel.
> **Simulated** (same screens as the prototype, read-only, every action shows a "Simulated" toast): Quick Search, Saved searches, AI reports (saved reports show real numbers from the database views; generating a new one is Simulated), Obligations, Vendors, Agents, Knowledge base, Integrations, free-chat Assistant.
> Simulated screens read the seeded database where a view already exists (`v_obligations`, `v_contract_terms`); otherwise they use static data copied from `prototype/data.js`. No AI calls, no writes.

### 4.1 Quick Search — Simulated (see scope note)
Route `/` (home) and `/search` (results). Prototype: `pHome`, `pSearch`, `runSearch`, `runCompare`, `cmpBody`.

Two modes in a segmented switch: **Search clauses** and **Compare vendors**. Each mode has its own placeholder, suggested chips per role, and submit label.

**Search clauses** (Build):
- Input: free text, Arabic or English.
- The server understands the query (AI step `search.understand`, Haiku) into concepts + clause topics + search terms (both languages), then runs Postgres full-text search over `clauses`, plus topic matches. See `05-AI-PIPELINES.md §5`.
- Results page: the "Understood as" chips (concepts), "N contracts searched", buttons "Compare side by side" and "Ask the assistant"; a count line ("X passages in Y contracts, showing the 40 strongest"); result cards: vendor, contract title, "Clause n · heading" badge, **Meaning match** badge when matched by topic but not by words, document name, the clause text with matched words highlighted, Arabic text under it when present. Clicking opens the viewer at that clause.
- Ranking: exact word hits ×3, topic match +4, vendor/department/type match +1, master document beats amendments by 1, ties broken by yearly value (as `runSearch`).
- Nothing found: the gray alert "Nothing in your contracts matches … Searched N contracts and M documents. Try other words." Never invent results.

**Compare vendors** (Build):
- Input: a comparison question. AI step `compare.plan` (Sonnet) picks **columns** from the fixed field list and a **row filter** (category / department / type). Values come from the database, not from the AI.
- Table: "Vendor and contract", "Yearly value", one column per field. Each cell shows the value, links to its clause (citation), and is highlighted with the playbook reason when it breaks the playbook (`playbook.check`). Insurance policies show "Not applicable" for liability cap.
- Summary alert: "N values break the playbook or could not be found" (warning) or "All values meet the playbook" (info).
- "Understood as" chips: contract count, column names, "Checked against the playbook".
- Unknown question → fall back to the default columns liability cap, price increase, termination (as prototype).

**Save search** (Build): saves query + mode + understood concepts + result count. Disabled when already saved.

Acceptance: chips from the prototype for each role return non-empty, sensible results on seed data; "termination without penalty" returns termination clauses with Meaning match badges; Arabic query "الإنهاء" returns termination clauses; compare "Liability caps across vendors" flags Hayat and Saudi Fleet (no cap found) and Nour (SAR 500K, 0.45× fees, below 1×); Sehha (insurance) shows "Not applicable".

### 4.2 Saved searches — Simulated (see scope note)
Prototype `pSaved`. Table: Search (query + "Search/Compare · concepts"), Results last run, Saved, Last run, actions (Run, Delete). Clicking a row re-runs it in the right mode on current data and updates "Last run" and the count. Empty state as prototype.

### 4.3 Contracts (repository) — Build
Prototype `pRepository`.
- Header: "N contracts · M documents", buttons Ask and Upload contracts.
- Tabs: **All** and **Pending review** (documents whose status is `needs_review` or `failed`, with the reason and actions Open / Retry / Delete).
- Toolbar: search (vendor, contract, type), Type filter, Department filter, "Sorted by the next date to act".
- Table columns: Contract (vendor name + title · type, expand chevron), Department (+ owner), Contact person (+ email), Yearly value (+ "one-off"), Renewal or end (+ "Auto-renews 12 mo" / "No auto-renewal"), Status badge (Conflict to review / Needs review / countdown to next decision date — red ≤30 days, amber ≤90, gray otherwise; tooltip as prototype), actions: **Renewal brief** button, row menu (Open contract, Upload amendment, Download original, Delete — Delete asks to confirm).
- Expanded row: one sub-row per document in the family: name, kind · date · pages, source, Open.
- Sort: by the next key date ascending (`keyDate`).

### 4.4 Upload — Build (Drive/OneDrive sources Simulated)
Prototype `uploadModal`.
- Drop zone + Browse: PDF, DOCX, JPG/PNG scans. Arabic and English. Limit in this slice: 10 files per batch, 20 MB each (show the limit).
- Source buttons Google Drive, OneDrive, Signit: **Simulated** — they open the same modal with a toast "Connect in Integrations (simulated in this demo)".
- Per file: progress through steps **Uploading → Reading → Classifying → Extracting → Checking → Ready**, then a result badge:
  - "Ready: N values found" (primary)
  - "Ready: grouped with <contract>" when classified as an amendment/SOW of an existing contract
  - "Needs review: <reason>" (warning) — e.g. unreadable pages, low confidence, quote not found
  - "Failed: <reason>" (error) — e.g. password-protected, not a contract, too large
- "Go to contracts" enables when all files finish.
- Processing runs step by step from the client (one API call per step) so no single request is long. See `04-API.md`.

### 4.5 Document viewer — Build
Prototype `openDoc`, `renderViewer`, `extracted`.
- Header: Back, "Vendor · document name", "kind · date · pages · source", document switcher (all documents in the family), Renewal brief button.
- Left: the document. **Digital PDF:** rendered pages (pdf.js) with the cited clause highlighted using stored word positions. **Scanned / no positions:** the page image plus a text panel of the read text with the clause highlighted there. Arabic clauses render RTL.
- Right, tab **Extracted**: groups Terms, Renewal, Financials, Risk and protections, Obligations — fields exactly as `extracted()` in the prototype. Each field: label, value, trust badge (Verified / AI-read / Needs review / Conflict / Calculated / Not found). Clicking a field highlights its clause.
  - Needs review → buttons **Mark verified** and **Edit value** (edit stores the person's value, trust Verified, keeps the AI value in history).
  - Conflict → **Resolve: Arabic prevails** / **Resolve: English prevails** (and the reason line from the contract's prevailing-language clause when present).
  - Every change writes the audit log and recomputes dates.
- Right, tab **Ask this contract**: chat scoped to this contract family (AI `ask.contract`). Suggested chips: "Renewal brief for this contract", "What are the termination rights?", "What obligations are due?"

### 4.6 Assistant panel — Build: renewal brief only (free chat Simulated)
Prototype `renderAsst`, `ask`, `answer`, `brief`.
- Opens from the nav, from Ask buttons, from "Renewal brief". Header shows scope: "Asking about <vendor> · All contracts" or "Asking across all N contracts".
- Answers stream in. Citations are numbered chips; clicking opens the viewer at the clause.
- Routing (code rule): a contract in scope → `ask.contract`; otherwise → `ask.portfolio`. "Renewal brief for <vendor>" → `brief`. See `05-AI-PIPELINES.md`.
- Not found → "I couldn't find this in your contracts. I searched … I won't guess." Never answer from general knowledge about the contracts.
- Renewal brief sections: Renewal brief: <vendor> (title · department · owner) → Key dates → What we pay → Leverage → Risks → Suggested ask; buttons "Send to <owner>" (Simulated: toast "Brief sent to … in Slack") and Copy (real clipboard).

### 4.7 Renewals — Build (sending reminders Simulated)
Prototype `pRenewals`, `evDrawer`, `rulesModal`.
- Header: Calendar / Timeline switch, Year select (2026–2028), Reminder rules.
- **Summary card** "Next 90 days, summarised by Mohla": the sentence is a **template filled by code** from the events (counts, value at stake, most urgent contract, conflict note) exactly like the prototype. "Ask a follow-up" opens the Assistant with "What needs a decision in the next 90 days?". Chips under it (up to 6) open the event drawer.
- **Legend** with checkboxes per event type and a tooltip explaining each type (opt-out explains "end date minus notice period").
- **Calendar**: 12 month boxes; each event: day, colored dot, vendor + label; current month highlighted.
- **Timeline**: one row per contract with events in the year; decision-window bar (120 days before opt-out), break-option bar, diamonds per date, obligation dots, today line.
- **Event drawer**: Dates (with citations), Money, People, Reminders (rules that apply), buttons Open contract / Renewal brief.
- **Reminder rules** modal: table of rules + add form (Days, Before, Applies to, Notify, Channel). Rules are stored. The dates engine creates `reminders` rows with `status = 'simulated'`; nothing is sent.

### 4.8 Obligations — Simulated
Prototype `pObligations`, `oblDrawer`.
- KPIs: Overdue, Due in 30 days (+ across N contracts), Ours open, Theirs open (as prototype).
- Toolbar: All / Ours / Theirs, status filter, search.
- Table: Obligation (+ recurrence · amount), Type, Whose, Contract, Owner, Due, Status, Source (citation).
- Drawer: badges, due + countdown, repeats, amount, owner, counterparty, consequence, clause citation, Evidence drop zone (**Simulated**: shows the file name, not stored), **Mark done** (Build: status done + audit), Remind owner (Simulated: toast).
- Status is computed: overdue (past due, not done), due (≤14 days), upcoming, done.

### 4.9 Vendors — Simulated
Prototype `pVendors`, `vendorDrawer`, `vendorRows`.
- Table: Vendor (+ CR · city), Category, Contracts, Yearly value, Share of category, Next date, Primary contact, Flags (e.g. "Above 50% of category", "Critical service").
- Export CSV (Build, real download) for all vendors and per vendor.
- Drawer: KPIs, contacts, contracts (with next date), Export, Renewal brief.
- Vendors are created by classification/extraction (party names) and matched to existing ones by normalized name or CR number.

### 4.10 AI reports — Simulated (see scope note)
Prototype `pReports`, `dash`, `genReport`.
- Left card **Saved reports** (+ New). Right: the question box "What do you want to report? — try …" + Generate; the current report card with title, "Last run … · from N contracts", Run again, Export to PowerPoint.
- Generate: AI step `report.plan` (Sonnet) turns the question into a **query spec** (validated); code compiles it to SQL on read-only views and renders KPI tiles, bar lists and tables like `dash()`. Unsupported → "The contracts do not hold the data this question needs. Mohla will not estimate it."
- Seed the four saved reports from the prototype (r1–r4) as stored query specs.
- Run again re-executes the stored spec without AI. Export to PowerPoint → toast (Simulated).

### 4.11 Agents — Simulated
Prototype `pAgents`, `agentDrawer`, `agentPreview`, `TRIG`, `ACT`.
- Cards: name, on/off toggle, Trigger, Only if, Task, Sends to, Last run, Test run, Edit.
- Drawer: Name, Trigger (list from `TRIG` incl. **Custom (describe it)** which shows a sentence field and hides "Only if"), Only if, Task, Send result to (`ACT`), Recipient. Guardrail alert: vendor messages are drafts only.
- **Test run** (Build): runs the task once through `ask.portfolio` (or `brief` when the task asks for one) on current data and shows the message preview. Nothing is sent.
- Scheduled runs and actual sending: **Later** (job queue). The toggle is stored.

### 4.12 Knowledge base — Simulated
Prototype `pKb`.
- Tabs: **Playbook** (table: Clause, Preferred, Fallback, Not acceptable, Applies to; the machine-checkable rule is stored behind each row), **Laws and regulations** (Document, Jurisdiction, Area, Added, Used by AI toggle; the "not legal advice" alert), **Company documents**.
- Upload document: stores the file and lists it (text extraction reuse from ingestion); using uploaded KB documents inside answers is **Later**. Playbook rows are editable in a simple form (Build).

### 4.13 Integrations — Simulated
Prototype `pIntegrations`. Cards for Signit, Google Drive, OneDrive, Slack, Microsoft Teams, Gmail with Connect buttons that flip to "Connected (demo)" and a toast. Nothing connects.

---

## 5. Cross-cutting behavior

- **Trust badges** everywhere a value appears: Verified (green), AI-read (blue), Needs review (amber), Conflict (red), Calculated (gray), Not found (gray). Same component as the prototype `tbadge`.
- **Citations**: numbered chip → viewer at the clause. Every AI answer, brief, compare cell and report row that shows a contract value has one.
- **Audit log**: every verify, edit, resolve, mark done, rule change, agent change. Shown in the event drawer for a contract (last 5) — Build.
- **Errors**: AI failure → the item shows "Needs review" or the page shows the not-found state; a toast offers Retry. Never a blank page.
- **Rate limits** (public demo): uploads 10/hour/IP, AI questions 30/hour/IP; friendly message when hit.
- **Language**: UI in English (as prototype). Contract text in Arabic shows Arabic, RTL.

## 6. Out of scope for this slice (Later) — keep a "Left out, and why" list in the README

Real login/SSO and roles, multi-tenant isolation beyond `org_id`, background job queue and scheduled agent runs, real sending to Slack/Teams/Gmail, real Drive/OneDrive/Signit import, vector search and reranking, Arabic full-text dictionary tuning, KB documents used inside answers, PowerPoint export, Saudi-region hosting, monitoring and alerting.
