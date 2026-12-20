// Drizzle schema. Must produce exactly db/schema.sql (checked by `npm run db:check`).
// Every table carries org_id; every query filters by it. Views live in a SQL migration (drizzle/0001_views.sql).
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const day = (name: string) => date(name, { mode: "string" });
// numeric comes back from postgres.js as a string; keep it a string so no precision is lost.
const orgId = () =>
  uuid("org_id")
    .notNull()
    .references(() => orgs.id, { onDelete: "cascade" });

// ---------- Enums ----------
export const userRole = pgEnum("user_role", ["legal", "procurement", "executive"]);
export const contractSource = pgEnum("contract_source", ["upload", "scan", "signit", "drive", "onedrive", "seed"]);
export const docKind = pgEnum("doc_kind", [
  "master",
  "amendment",
  "sow",
  "order_form",
  "annex",
  "schedule",
  "guarantee",
  "nda",
  "policy",
  "other",
]);
export const docStatus = pgEnum("doc_status", [
  "uploaded",
  "reading",
  "classifying",
  "extracting",
  "checking",
  "ready",
  "needs_review",
  "failed",
]);
export const textSource = pgEnum("text_source", ["text_layer", "claude_ocr", "docx"]);
export const langCode = pgEnum("lang_code", ["ar", "en", "bilingual", "unknown"]);
export const clauseTopic = pgEnum("clause_topic", [
  "parties",
  "scope",
  "term",
  "renewal",
  "termination",
  "break_option",
  "fees",
  "price_increase",
  "payment",
  "liability",
  "indemnity",
  "sla",
  "guarantee",
  "insurance",
  "data_protection",
  "confidentiality",
  "governing_law",
  "language",
  "obligation",
  "other",
]);
export const trustStatus = pgEnum("trust_status", [
  "verified",
  "ai_read",
  "needs_review",
  "conflict",
  "calculated",
  "not_found",
]);
export const obligationDir = pgEnum("obligation_dir", ["ours", "theirs"]);
export const obligationType = pgEnum("obligation_type", [
  "payment",
  "reporting",
  "guarantee",
  "insurance",
  "notice",
  "service_level",
  "compliance",
  "delivery",
  "other",
]);
export const obligationState = pgEnum("obligation_state", ["upcoming", "due", "overdue", "done"]);
export const eventType = pgEnum("event_type", [
  "optout",
  "decision_window",
  "renewal",
  "expiry",
  "option_opens",
  "option_closes",
  "guarantee_expiry",
  "obligation",
]);
export const savedKind = pgEnum("saved_kind", ["search", "compare"]);
export const kbKind = pgEnum("kb_kind", ["law", "company_doc"]);
export const agentAction = pgEnum("agent_action", ["slack", "teams", "gmail_team", "gmail_vendor_draft", "task"]);

// ---------- Org, users ----------
export const orgs = pgTable("orgs", {
  id: id(),
  slug: text("slug").notNull().unique("orgs_slug_key"),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: id(),
  orgId: orgId(),
  name: text("name").notNull(),
  initials: text("initials").notNull(),
  email: text("email"),
  role: userRole("role").notNull(),
  title: text("title"),
  createdAt: createdAt(),
});

// ---------- Vendors ----------
export const vendors = pgTable(
  "vendors",
  {
    id: id(),
    orgId: orgId(),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    nameNorm: text("name_norm").notNull(),
    crNumber: text("cr_number"),
    city: text("city"),
    category: text("category").notNull().default("Other"),
    critical: boolean("critical").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [unique("vendors_org_id_name_norm_key").on(t.orgId, t.nameNorm)],
);

export const vendorContacts = pgTable("vendor_contacts", {
  id: id(),
  orgId: orgId(),
  vendorId: uuid("vendor_id")
    .notNull()
    .references(() => vendors.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  role: text("role"),
  email: text("email"),
  phone: text("phone"),
  isPrimary: boolean("is_primary").notNull().default(false),
});

// ---------- Contracts and documents ----------
export const contracts = pgTable(
  "contracts",
  {
    id: id(),
    orgId: orgId(),
    vendorId: uuid("vendor_id").references(() => vendors.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    type: text("type").notNull(),
    department: text("department"),
    ownerName: text("owner_name"),
    ownerRole: text("owner_role"),
    source: contractSource("source").notNull().default("upload"),
    slug: text("slug"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("contracts_org_idx").on(t.orgId)],
);

export interface DateQuote {
  date: string;
  clauseId: string;
  clauseNo: string | null;
  quote: string;
}
export type DateQuotes = { signed?: DateQuote; effective?: DateQuote };

export const documents = pgTable(
  "documents",
  {
    id: id(),
    orgId: orgId(),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "cascade" }),
    kind: docKind("kind"),
    name: text("name").notNull(),
    filePath: text("file_path").notNull(),
    fileName: text("file_name").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    pages: integer("pages"),
    signedDate: day("signed_date"),
    effectiveDate: day("effective_date"),
    language: langCode("language").notNull().default("unknown"),
    prevailingLanguage: langCode("prevailing_language"),
    textSource: textSource("text_source"),
    status: docStatus("status").notNull().default("uploaded"),
    statusReason: text("status_reason"),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    // Where Extract read the signed and effective dates (clause + exact quote), when it found them (T7).
    dateQuotes: jsonb("date_quotes").$type<DateQuotes>(),
  },
  (t) => [
    index("documents_contract_idx").on(t.contractId),
    index("documents_status_idx").on(t.orgId, t.status),
  ],
);

export interface PageWord {
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export const pages = pgTable(
  "pages",
  {
    id: id(),
    orgId: orgId(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    pageNo: integer("page_no").notNull(),
    text: text("text").notNull(),
    words: jsonb("words").$type<PageWord[]>(),
    source: textSource("source").notNull(),
    quality: jsonb("quality").$type<Record<string, number>>(),
  },
  (t) => [unique("pages_document_id_page_no_key").on(t.documentId, t.pageNo)],
);

export const clauses = pgTable(
  "clauses",
  {
    id: id(),
    orgId: orgId(),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ord: integer("ord").notNull(),
    clauseNo: text("clause_no"),
    heading: text("heading"),
    text: text("text").notNull(),
    lang: langCode("lang").notNull(),
    pairClauseId: uuid("pair_clause_id").references((): AnyPgColumn => clauses.id, { onDelete: "set null" }),
    topic: clauseTopic("topic"),
    pageFrom: integer("page_from"),
    pageTo: integer("page_to"),
    charStart: integer("char_start"),
    charEnd: integer("char_end"),
    supersededBy: uuid("superseded_by").references((): AnyPgColumn => clauses.id, { onDelete: "set null" }),
    tsv: tsvector("tsv").generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(heading, '') || ' ' || text) || to_tsvector('simple', coalesce(heading, '') || ' ' || text)`,
    ),
    /** Where the clause sits on each page, in PDF points (top-left origin); null when unknown. */
    boxes: jsonb("boxes").$type<{ page: number; x: number; y: number; w: number; h: number }[]>(),
  },
  (t) => [
    index("clauses_doc_idx").on(t.documentId, t.ord),
    index("clauses_tsv_idx").using("gin", t.tsv),
    index("clauses_topic_idx").on(t.orgId, t.topic),
  ],
);

// ---------- Extracted fields (source of truth for every contract value) ----------
export const extractedFields = pgTable(
  "extracted_fields",
  {
    id: id(),
    orgId: orgId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").references(() => documents.id, { onDelete: "cascade" }),
    fieldKey: text("field_key").notNull(),
    lang: langCode("lang"),
    valueText: text("value_text"),
    valueNum: numeric("value_num"),
    valueDate: day("value_date"),
    valueBool: boolean("value_bool"),
    valueJson: jsonb("value_json"),
    unit: text("unit"),
    quote: text("quote"),
    clauseId: uuid("clause_id").references(() => clauses.id, { onDelete: "set null" }),
    page: integer("page"),
    confidence: numeric("confidence", { precision: 3, scale: 2 }),
    trust: trustStatus("trust").notNull(),
    trustReason: text("trust_reason"),
    conflictGroup: uuid("conflict_group"),
    isCurrent: boolean("is_current").notNull().default(true),
    setBy: text("set_by").notNull().default("ai"),
    model: text("model"),
    promptVersion: text("prompt_version"),
    verifiedBy: uuid("verified_by").references(() => users.id),
    verifiedAt: ts("verified_at"),
    createdAt: createdAt(),
  },
  (t) => [index("ef_contract_idx").on(t.contractId, t.fieldKey).where(sql`is_current`)],
);

// ---------- Obligations ----------
export const obligations = pgTable(
  "obligations",
  {
    id: id(),
    orgId: orgId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    clauseId: uuid("clause_id").references(() => clauses.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    type: obligationType("type").notNull(),
    direction: obligationDir("direction").notNull(),
    ownerName: text("owner_name"),
    dueDate: day("due_date"),
    recurrence: text("recurrence"),
    amount: numeric("amount"),
    consequence: text("consequence"),
    quote: text("quote"),
    trust: trustStatus("trust").notNull().default("ai_read"),
    doneAt: ts("done_at"),
    doneBy: uuid("done_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index("obligations_due_idx").on(t.orgId, t.dueDate)],
);

// ---------- Calculated events (dates engine output; rebuilt per contract) ----------
export const contractEvents = pgTable(
  "contract_events",
  {
    id: id(),
    orgId: orgId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    obligationId: uuid("obligation_id").references(() => obligations.id, { onDelete: "cascade" }),
    type: eventType("type").notNull(),
    date: day("date").notNull(),
    endDate: day("end_date"),
    label: text("label").notNull(),
    basis: text("basis"),
    sourceFieldIds: uuid("source_field_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
    computedAt: ts("computed_at").notNull().defaultNow(),
  },
  (t) => [index("events_date_idx").on(t.orgId, t.date)],
);

// ---------- Reminders ----------
export const reminderRules = pgTable(
  "reminder_rules",
  {
    id: id(),
    orgId: orgId(),
    daysBefore: integer("days_before").notNull(),
    eventKind: text("event_kind").notNull(),
    scope: text("scope").notNull(),
    notify: text("notify").notNull(),
    channel: text("channel").notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [check("reminder_rules_days_before_check", sql`${t.daysBefore} > 0`)],
);

export const reminders = pgTable(
  "reminders",
  {
    id: id(),
    orgId: orgId(),
    ruleId: uuid("rule_id")
      .notNull()
      .references(() => reminderRules.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => contractEvents.id, { onDelete: "cascade" }),
    sendOn: day("send_on").notNull(),
    status: text("status").notNull().default("simulated"),
  },
  (t) => [unique("reminders_rule_id_event_id_key").on(t.ruleId, t.eventId)],
);

// ---------- Knowledge base ----------
export const playbookRules = pgTable("playbook_rules", {
  id: id(),
  orgId: orgId(),
  clause: text("clause").notNull(),
  preferred: text("preferred").notNull(),
  fallback: text("fallback"),
  notAcceptable: text("not_acceptable"),
  appliesTo: text("applies_to").notNull(),
  checkJson: jsonb("check_json").notNull(),
  ord: integer("ord").notNull().default(0),
});

export const kbDocuments = pgTable("kb_documents", {
  id: id(),
  orgId: orgId(),
  kind: kbKind("kind").notNull(),
  name: text("name").notNull(),
  jurisdiction: text("jurisdiction"),
  area: text("area"),
  usedByAi: boolean("used_by_ai").notNull().default(true),
  filePath: text("file_path"),
  text: text("text"),
  addedAt: day("added_at")
    .notNull()
    .default(sql`CURRENT_DATE`),
});

// ---------- Saved searches, reports, agents ----------
export const savedSearches = pgTable("saved_searches", {
  id: id(),
  orgId: orgId(),
  userId: uuid("user_id").references(() => users.id),
  kind: savedKind("kind").notNull(),
  query: text("query").notNull(),
  understood: jsonb("understood"),
  resultCount: integer("result_count").notNull().default(0),
  lastRunAt: ts("last_run_at").notNull().defaultNow(),
  createdAt: createdAt(),
});

export const reports = pgTable("reports", {
  id: id(),
  orgId: orgId(),
  userId: uuid("user_id").references(() => users.id),
  question: text("question").notNull(),
  spec: jsonb("spec").notNull(),
  lastResult: jsonb("last_result"),
  lastRunAt: ts("last_run_at"),
  createdAt: createdAt(),
});

export const agents = pgTable("agents", {
  id: id(),
  orgId: orgId(),
  name: text("name").notNull(),
  triggerKind: text("trigger_kind").notNull(),
  triggerText: text("trigger_text").notNull(),
  triggerParams: jsonb("trigger_params").notNull().default({}),
  conditionText: text("condition_text"),
  taskPrompt: text("task_prompt").notNull(),
  action: agentAction("action").notNull(),
  recipient: text("recipient"),
  enabled: boolean("enabled").notNull().default(true),
  lastRunAt: ts("last_run_at"),
  lastResult: text("last_result"),
  createdAt: createdAt(),
});

export const agentRuns = pgTable("agent_runs", {
  id: id(),
  orgId: orgId(),
  agentId: uuid("agent_id")
    .notNull()
    .references(() => agents.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("test"),
  output: text("output"),
  sent: boolean("sent").notNull().default(false),
  createdAt: createdAt(),
});

// ---------- Assistant, AI calls, audit, limits ----------
export const askLogs = pgTable("ask_logs", {
  id: id(),
  orgId: orgId(),
  userId: uuid("user_id").references(() => users.id),
  contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
  route: text("route").notNull(),
  question: text("question").notNull(),
  answer: text("answer"),
  citations: jsonb("citations").notNull().default([]),
  droppedCitations: jsonb("dropped_citations").notNull().default([]),
  found: boolean("found").notNull(),
  createdAt: createdAt(),
});

export const llmCalls = pgTable(
  "llm_calls",
  {
    id: id(),
    orgId: uuid("org_id").references(() => orgs.id, { onDelete: "cascade" }),
    step: text("step").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
    latencyMs: integer("latency_ms"),
    ok: boolean("ok").notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("llm_calls_day_idx").on(t.createdAt)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    orgId: orgId(),
    userId: uuid("user_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "cascade" }),
    before: jsonb("before"),
    after: jsonb("after"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_contract_idx").on(t.contractId, t.createdAt.desc().nullsFirst())],
);

export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: ts("window_start").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ name: "rate_limits_pkey", columns: [t.key, t.windowStart] })],
);

export const integrations = pgTable(
  "integrations",
  {
    id: id(),
    orgId: orgId(),
    provider: text("provider").notNull(),
    connected: boolean("connected").notNull().default(false),
  },
  (t) => [unique("integrations_org_id_provider_key").on(t.orgId, t.provider)],
);
