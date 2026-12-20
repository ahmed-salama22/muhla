-- Mohla · reference schema (PostgreSQL 15+, Supabase)
-- The Drizzle schema in src/lib/db/schema.ts must produce exactly this.
-- Every table carries org_id; every query filters by it.

create extension if not exists pgcrypto;

-- ---------- Enums ----------
create type user_role        as enum ('legal', 'procurement', 'executive');
create type contract_source  as enum ('upload', 'scan', 'signit', 'drive', 'onedrive', 'seed');
create type doc_kind         as enum ('master', 'amendment', 'sow', 'order_form', 'annex', 'schedule', 'guarantee', 'nda', 'policy', 'other');
create type doc_status       as enum ('uploaded', 'reading', 'classifying', 'extracting', 'checking', 'ready', 'needs_review', 'failed');
create type text_source      as enum ('text_layer', 'claude_ocr', 'docx');
create type lang_code        as enum ('ar', 'en', 'bilingual', 'unknown');
create type clause_topic     as enum ('parties', 'scope', 'term', 'renewal', 'termination', 'break_option', 'fees',
                                      'price_increase', 'payment', 'liability', 'indemnity', 'sla', 'guarantee',
                                      'insurance', 'data_protection', 'confidentiality', 'governing_law', 'language',
                                      'obligation', 'other');
create type trust_status     as enum ('verified', 'ai_read', 'needs_review', 'conflict', 'calculated', 'not_found');
create type obligation_dir   as enum ('ours', 'theirs');
create type obligation_type  as enum ('payment', 'reporting', 'guarantee', 'insurance', 'notice', 'service_level', 'compliance', 'delivery', 'other');
create type obligation_state as enum ('upcoming', 'due', 'overdue', 'done');
create type event_type       as enum ('optout', 'decision_window', 'renewal', 'expiry', 'option_opens', 'option_closes', 'guarantee_expiry', 'obligation');
create type saved_kind       as enum ('search', 'compare');
create type kb_kind          as enum ('law', 'company_doc');
create type agent_action     as enum ('slack', 'teams', 'gmail_team', 'gmail_vendor_draft', 'task');

-- ---------- Org, users ----------
create table orgs (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  created_at  timestamptz not null default now()
);

create table users (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  name        text not null,
  initials    text not null,
  email       text,
  role        user_role not null,
  title       text,
  created_at  timestamptz not null default now()
);

-- ---------- Vendors ----------
create table vendors (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  name        text not null,
  name_ar     text,
  name_norm   text not null,              -- lowercased, punctuation and legal suffixes stripped; used for matching
  cr_number   text,                       -- Saudi commercial registration
  city        text,
  category    text not null default 'Other',  -- Facilities, IT, Real estate, Logistics, HR benefits, Telecom, Projects, Strategy, Other
  critical    boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (org_id, name_norm)
);

create table vendor_contacts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  vendor_id   uuid not null references vendors(id) on delete cascade,
  name        text not null,
  role        text,
  email       text,
  phone       text,
  is_primary  boolean not null default false
);

-- ---------- Contracts and documents ----------
create table contracts (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references orgs(id) on delete cascade,
  vendor_id     uuid references vendors(id) on delete set null,
  title         text not null,
  type          text not null,            -- 'Master services agreement', 'Lease', 'Insurance policy', 'NDA', ...
  department    text,                     -- org metadata, set by a person or seed, not extracted
  owner_name    text,
  owner_role    text,
  source        contract_source not null default 'upload',
  slug          text,                     -- stable seed key, e.g. 'c-hayat'
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index contracts_org_idx on contracts(org_id);

create table documents (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references orgs(id) on delete cascade,
  contract_id    uuid references contracts(id) on delete cascade,   -- null until classified
  kind           doc_kind,
  name           text not null,
  file_path      text not null,           -- Storage object key
  file_name      text not null,
  mime           text not null,
  size_bytes     integer not null,
  pages          integer,
  signed_date    date,
  effective_date date,                    -- amendments override earlier documents from this date
  language       lang_code not null default 'unknown',
  prevailing_language lang_code,          -- from the language clause, if any
  text_source    text_source,
  status         doc_status not null default 'uploaded',
  status_reason  text,                    -- shown in Pending review and upload results
  uploaded_by    uuid references users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  date_quotes    jsonb                    -- {signed?, effective?: {date, clauseId, clauseNo, quote}} from Extract (added in T7)
);
create index documents_contract_idx on documents(contract_id);
create index documents_status_idx on documents(org_id, status);

create table pages (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  document_id  uuid not null references documents(id) on delete cascade,
  page_no      integer not null,
  text         text not null,
  words        jsonb,                     -- [{t, x, y, w, h}] in PDF points; null for scans
  source       text_source not null,
  quality      jsonb,                     -- {chars, arabicPresentationForms, reversedRatio}
  unique (document_id, page_no)
);

create table clauses (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null references orgs(id) on delete cascade,
  contract_id     uuid references contracts(id) on delete cascade,
  document_id     uuid not null references documents(id) on delete cascade,
  ord             integer not null,       -- order inside the document
  clause_no       text,                   -- '12.2', 'المادة 12'
  heading         text,
  text            text not null,
  lang            lang_code not null,
  pair_clause_id  uuid references clauses(id) on delete set null,  -- Arabic <-> English twin in bilingual docs
  topic           clause_topic,           -- set by Extract
  page_from       integer,
  page_to         integer,
  char_start      integer,                -- offsets into the concatenated document text
  char_end        integer,
  superseded_by   uuid references clauses(id) on delete set null,  -- set when a later amendment replaces it
  tsv             tsvector generated always as (
                    to_tsvector('english', coalesce(heading, '') || ' ' || text) ||
                    to_tsvector('simple',  coalesce(heading, '') || ' ' || text)
                  ) stored,
  boxes           jsonb                   -- [{page, x, y, w, h}] in PDF points, top-left origin: where the clause
                                          -- sits on each page (viewer highlight); null when unknown (added in T5)
);
create index clauses_doc_idx on clauses(document_id, ord);
create index clauses_tsv_idx on clauses using gin(tsv);
create index clauses_topic_idx on clauses(org_id, topic);

-- ---------- Extracted fields (source of truth for every contract value) ----------
create table extracted_fields (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references orgs(id) on delete cascade,
  contract_id    uuid not null references contracts(id) on delete cascade,
  document_id    uuid references documents(id) on delete cascade,
  field_key      text not null,           -- see docs/03-DATA-MODEL.md §Field registry
  lang           lang_code,               -- which language version this value was read from
  value_text     text,
  value_num      numeric,
  value_date     date,
  value_bool     boolean,
  value_json     jsonb,                   -- structured values (parties list, SLA detail)
  unit           text,                    -- 'SAR', 'days', 'months', '%'
  quote          text,                    -- exact words from the clause
  clause_id      uuid references clauses(id) on delete set null,
  page           integer,
  confidence     numeric(3,2),            -- 0.00–1.00, from the model
  trust          trust_status not null,
  trust_reason   text,                    -- 'Quote not found in clause 9.1', 'Arabic says 90, English says 60'
  conflict_group uuid,                    -- same id on the AR and EN values that disagree
  is_current     boolean not null default true,  -- false when superseded by an amendment or a person's edit
  set_by         text not null default 'ai',     -- 'ai', 'person', 'engine', 'seed'
  model          text,
  prompt_version text,
  verified_by    uuid references users(id),
  verified_at    timestamptz,
  created_at     timestamptz not null default now()
);
create index ef_contract_idx on extracted_fields(contract_id, field_key) where is_current;

-- ---------- Obligations ----------
create table obligations (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  contract_id  uuid not null references contracts(id) on delete cascade,
  clause_id    uuid references clauses(id) on delete set null,
  title        text not null,
  type         obligation_type not null,
  direction    obligation_dir not null,
  owner_name   text,
  due_date     date,
  recurrence   text,                     -- 'Once', 'Monthly, by the 5th', 'Quarterly'
  amount       numeric,
  consequence  text,
  quote        text,
  trust        trust_status not null default 'ai_read',
  done_at      timestamptz,
  done_by      uuid references users(id),
  created_at   timestamptz not null default now()
);
create index obligations_due_idx on obligations(org_id, due_date);

-- ---------- Calculated events (dates engine output; rebuilt per contract) ----------
create table contract_events (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references orgs(id) on delete cascade,
  contract_id    uuid not null references contracts(id) on delete cascade,
  obligation_id  uuid references obligations(id) on delete cascade,
  type           event_type not null,
  date           date not null,
  end_date       date,                    -- for windows/bars
  label          text not null,           -- 'Opt-out deadline', 'Break option closes'
  basis          text,                    -- 'End 31 Mar 2027 − 90 days notice (Arabic prevails)'
  source_field_ids uuid[] not null default '{}',
  computed_at    timestamptz not null default now()
);
create index events_date_idx on contract_events(org_id, date);

-- ---------- Reminders ----------
create table reminder_rules (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  days_before  integer not null check (days_before > 0),
  event_kind   text not null,             -- 'opt-out deadline', 'renewal or end date', 'expiry', 'obligation due date'
  scope        text not null,             -- 'All contracts', 'Contracts above SAR 1M', 'IT department', ...
  notify       text not null,             -- 'Contract owner', 'Contract owner and Procurement', 'Legal', 'Finance'
  channel      text not null,             -- 'Email', 'Slack', 'Teams'
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);

create table reminders (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  rule_id      uuid not null references reminder_rules(id) on delete cascade,
  event_id     uuid not null references contract_events(id) on delete cascade,
  send_on      date not null,
  status       text not null default 'simulated',  -- never sent in this slice
  unique (rule_id, event_id)
);

-- ---------- Knowledge base ----------
create table playbook_rules (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references orgs(id) on delete cascade,
  clause         text not null,           -- 'Liability cap'
  preferred      text not null,
  fallback       text,
  not_acceptable text,
  applies_to     text not null,
  check_json     jsonb not null,          -- machine-checkable rule, see docs/05-AI-PIPELINES.md §7
  ord            integer not null default 0
);

create table kb_documents (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  kind         kb_kind not null,
  name         text not null,
  jurisdiction text,
  area         text,
  used_by_ai   boolean not null default true,
  file_path    text,
  text         text,
  added_at     date not null default current_date
);

-- ---------- Saved searches, reports, agents ----------
create table saved_searches (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  user_id      uuid references users(id),
  kind         saved_kind not null,
  query        text not null,
  understood   jsonb,                     -- concepts / columns used
  result_count integer not null default 0,
  last_run_at  timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

create table reports (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references orgs(id) on delete cascade,
  user_id      uuid references users(id),
  question     text not null,
  spec         jsonb not null,            -- validated ReportSpec, see docs/05-AI-PIPELINES.md §6
  last_result  jsonb,
  last_run_at  timestamptz,
  created_at   timestamptz not null default now()
);

create table agents (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references orgs(id) on delete cascade,
  name           text not null,
  trigger_kind   text not null,           -- one of TRIG in prototype/app.js, or 'custom'
  trigger_text   text not null,           -- shown on the card; the sentence when custom
  trigger_params jsonb not null default '{}',
  condition_text text,                    -- 'Only if'; null when custom
  task_prompt    text not null,
  action         agent_action not null,
  recipient      text,
  enabled        boolean not null default true,
  last_run_at    timestamptz,
  last_result    text,
  created_at     timestamptz not null default now()
);

create table agent_runs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  agent_id    uuid not null references agents(id) on delete cascade,
  kind        text not null default 'test',  -- 'test' now; 'scheduled' later
  output      text,
  sent        boolean not null default false, -- always false in this slice
  created_at  timestamptz not null default now()
);

-- ---------- Assistant, AI calls, audit, limits ----------
create table ask_logs (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  user_id     uuid references users(id),
  contract_id uuid references contracts(id) on delete set null,
  route       text not null,              -- 'contract', 'portfolio', 'brief'
  question    text not null,
  answer      text,
  citations   jsonb not null default '[]',
  dropped_citations jsonb not null default '[]',
  found       boolean not null,
  created_at  timestamptz not null default now()
);

create table llm_calls (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid references orgs(id) on delete cascade,
  step           text not null,           -- 'read.ocr', 'classify', 'extract', 'ask.contract', ...
  model          text not null,
  prompt_version text not null,
  input_tokens   integer,
  output_tokens  integer,
  cost_usd       numeric(10,5),
  latency_ms     integer,
  ok             boolean not null,
  error          text,
  created_at     timestamptz not null default now()
);
create index llm_calls_day_idx on llm_calls(created_at);

create table audit_log (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  user_id     uuid references users(id),
  action      text not null,              -- 'field.verify', 'field.edit', 'conflict.resolve', 'obligation.done', 'rule.add', ...
  entity      text not null,
  entity_id   uuid,
  contract_id uuid references contracts(id) on delete cascade,
  before      jsonb,
  after       jsonb,
  note        text,
  created_at  timestamptz not null default now()
);
create index audit_contract_idx on audit_log(contract_id, created_at desc);

create table rate_limits (
  key         text not null,              -- 'ask:<ip>', 'upload:<ip>'
  window_start timestamptz not null,
  count       integer not null default 0,
  primary key (key, window_start)
);

create table integrations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs(id) on delete cascade,
  provider    text not null,              -- 'signit', 'google_drive', 'onedrive', 'slack', 'teams', 'gmail'
  connected   boolean not null default false,  -- simulated
  unique (org_id, provider)
);

-- ---------- Read-only views (Reports and Compare may only query these) ----------
create view v_contract_terms as
select
  c.org_id, c.id as contract_id, c.slug, c.title, c.type, c.department, c.owner_name,
  v.id as vendor_id, v.name as vendor_name, v.category as vendor_category, v.critical as vendor_critical,
  max(f.value_date) filter (where f.field_key = 'start_date')            as start_date,
  max(f.value_date) filter (where f.field_key = 'end_date')              as end_date,
  bool_or(f.value_bool) filter (where f.field_key = 'auto_renew')        as auto_renew,
  max(f.value_num)  filter (where f.field_key = 'renewal_term_months')   as renewal_term_months,
  max(f.value_num)  filter (where f.field_key = 'notice_days')           as notice_days,
  max(f.value_num)  filter (where f.field_key = 'annual_value')          as annual_value,
  max(f.value_num)  filter (where f.field_key = 'total_value')           as total_value,
  max(f.value_num)  filter (where f.field_key = 'price_increase_pct')    as price_increase_pct,
  max(f.value_num)  filter (where f.field_key = 'price_increase_cap_pct') as price_increase_cap_pct,
  max(f.value_num)  filter (where f.field_key = 'liability_cap_amount')  as liability_cap_amount,
  max(f.value_text) filter (where f.field_key = 'termination_summary')   as termination_summary,
  bool_or(f.value_bool) filter (where f.field_key = 'termination_for_convenience') as termination_for_convenience,
  max(f.value_text) filter (where f.field_key = 'payment_terms')         as payment_terms,
  max(f.value_text) filter (where f.field_key = 'data_protection')       as data_protection,
  bool_or(f.value_bool) filter (where f.field_key = 'personal_data')     as personal_data,
  max(f.value_text) filter (where f.field_key = 'governing_law')         as governing_law,
  max(f.value_text) filter (where f.field_key = 'contract_language')     as contract_language,
  max(f.value_date) filter (where f.field_key = 'break_option_from')     as break_option_from,
  max(f.value_date) filter (where f.field_key = 'break_option_to')       as break_option_to,
  max(f.value_num)  filter (where f.field_key = 'guarantee_amount')      as guarantee_amount,
  max(f.value_date) filter (where f.field_key = 'guarantee_expiry')      as guarantee_expiry,
  max(f.value_text) filter (where f.field_key = 'sla_summary')           as sla_summary,
  bool_or(f.trust = 'conflict')     as has_conflict,
  bool_or(f.trust = 'needs_review') as has_needs_review
from contracts c
left join vendors v on v.id = c.vendor_id
left join extracted_fields f on f.contract_id = c.id and f.is_current
group by c.org_id, c.id, v.id;
-- Note: for a field in conflict, two current values exist (AR and EN). The view's max() is only for listing;
-- the dates engine and UI read extracted_fields directly and apply the conflict rule (docs/05 §4).

create view v_events as
select e.org_id, e.contract_id, e.type, e.date, e.end_date, e.label, t.vendor_name, t.department,
       t.vendor_category, t.annual_value
from contract_events e join v_contract_terms t on t.contract_id = e.contract_id;

create view v_obligations as
select o.org_id, o.contract_id, o.title, o.type, o.direction, o.due_date, o.amount, o.done_at,
       t.vendor_name, t.department
from obligations o join v_contract_terms t on t.contract_id = o.contract_id;
