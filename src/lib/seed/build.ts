// Golden seed (07-SAMPLE-DATA §Golden seed): builds every row for the demo org from the sample files,
// with no AI calls. Pure apart from reading the PDFs it is handed; run.ts writes the rows.
//   contracts → documents (real page counts) → pages (text layer, or the source text for scans)
//   → clauses (source JSON, AR/EN twins linked) → extracted_fields (expected.json values, quote and
//   clause from each document's `evidence` map) → obligations o1–o11 → the 3 pending documents.
import type { schema } from "../db/client";
import { FIELDS, getField, isFieldKey, valueColumn, type FieldDef } from "../fields";
import { boxesFileName, boxesFor, parseBoxesFile, type BoxesFile } from "../pdf/boxes";
import { readTextLayer, type PdfPage } from "../pdf/text-layer";
import { normalizeVendorName } from "../vendors/normalize";
import {
  CONTRACT_FILES,
  EXPECTED,
  PENDING_FILES,
  clauseRef,
  type ExpectedField,
  type SampleDoc,
  type SampleFile,
} from "./data";
import {
  agentRows,
  companyDocRows,
  integrationRows,
  lawRows,
  playbookRows,
  reminderRuleRows,
  reportRows,
  userRows,
} from "./org";

type Insert<T extends { $inferInsert: unknown }> = T["$inferInsert"];

export interface SeedPlan {
  org: Insert<typeof schema.orgs>;
  users: Insert<typeof schema.users>[];
  vendors: Insert<typeof schema.vendors>[];
  vendorContacts: Insert<typeof schema.vendorContacts>[];
  contracts: Insert<typeof schema.contracts>[];
  documents: Insert<typeof schema.documents>[];
  pages: Insert<typeof schema.pages>[];
  clauses: Insert<typeof schema.clauses>[];
  extractedFields: Insert<typeof schema.extractedFields>[];
  obligations: Insert<typeof schema.obligations>[];
  playbookRules: Insert<typeof schema.playbookRules>[];
  kbDocuments: Insert<typeof schema.kbDocuments>[];
  agents: Insert<typeof schema.agents>[];
  reports: Insert<typeof schema.reports>[];
  integrations: Insert<typeof schema.integrations>[];
  reminderRules: Insert<typeof schema.reminderRules>[];
}

/** A file the seed needs: where it is stored, and its bytes. */
export interface SeedFile {
  key: string;
  fileName: string;
  mime: string;
}

export interface SeedOptions {
  orgSlug: string;
  mode: "sample" | "empty";
  today: string;
  /** Returns the bytes of a generated sample file (local disk in the CLI, Storage in the API). */
  readFile: (file: SeedFile) => Promise<Uint8Array>;
  /** Returns a document's clause boxes file, or null when there is none (highlight falls back to words). */
  readBoxes?: (file: SeedFile) => Promise<Uint8Array | null>;
  newId?: () => string;
}

const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Storage keys of the generated sample files: samples/out/<docSlug>.pdf and samples/out/pending/<name>. */
export function seedFiles(orgSlug: string): {
  contracts: SeedFile[];
  pending: SeedFile[];
  boxes: SeedFile[];
} {
  const pdfDocs = [...CONTRACT_FILES, ...PENDING_FILES]
    .flatMap((f) => f.documents)
    .filter((d) => d.format !== "docx");
  return {
    boxes: pdfDocs.map((d) => ({
      key: `${orgSlug}/seed/${boxesFileName(d.docSlug)}`,
      fileName: boxesFileName(d.docSlug),
      mime: "application/json",
    })),
    contracts: CONTRACT_FILES.flatMap((f) =>
      f.documents.map((d) => ({
        key: `${orgSlug}/seed/${d.docSlug}.pdf`,
        fileName: `${d.docSlug}.pdf`,
        mime: PDF,
      })),
    ),
    pending: PENDING_FILES.flatMap((f) =>
      f.documents.map((d) => ({
        // Storage keys allow only safe ASCII (no "–"); the file name keeps the person-facing name.
        key: `${orgSlug}/seed/pending/${d.docSlug}.${d.format === "docx" ? "docx" : "pdf"}`,
        fileName: d.fileName ?? `${d.docSlug}.pdf`,
        mime: d.format === "docx" ? DOCX : PDF,
      })),
    ),
  };
}

const SOURCE: Record<string, Insert<typeof schema.contracts>["source"]> = {
  Signit: "signit",
  Upload: "upload",
  "Upload (PDF)": "upload",
  "Upload (scan)": "scan",
  "Google Drive": "drive",
  OneDrive: "onedrive",
};

const OBLIGATION_TYPE: Record<string, Insert<typeof schema.obligations>["type"]> = {
  Payment: "payment",
  Reporting: "reporting",
  Guarantee: "guarantee",
  Insurance: "insurance",
  SLA: "service_level",
  Delivery: "delivery",
  Compliance: "compliance",
  Confidentiality: "compliance",
  Renewal: "other",
};

/** Seed confidence per trust status (the seed has no model; these keep the UI's thresholds honest). */
const CONFIDENCE: Record<string, string> = {
  verified: "1.00",
  ai_read: "0.95",
  conflict: "0.90",
  needs_review: "0.70",
};

/** Why a value needs review, per contract (the viewer shows this next to the badge). */
const NEEDS_REVIEW_REASON: Record<string, string> = {
  "c-rihla.price_increase_pct":
    "Stated only in the Order form 2026, not in the master agreement; confirm it applies to renewals",
  "c-burj.break_option_from": "Arabic date read with low confidence; confirm the break window",
  "c-burj.break_option_to": "Arabic date read with low confidence; confirm the break window",
};

/** Values that come from the absence of a clause: they have no quote and no clause (07 evidence map). */
const ABSENCE_REASON: Record<string, string> = {
  data_protection: "No data protection clause in the contract",
  personal_data: "The contract does not mention personal data",
  payment_terms: "No payment clause in the contract",
  liability_cap_amount: "No liability cap clause in the contract",
};

function layoutLang(doc: SampleDoc): "ar" | "en" | "bilingual" {
  if (doc.layout === "ar") return "ar";
  if (doc.layout === "en") return "en";
  return "bilingual";
}

/** Resolve extra documents that reuse another document's clauses (`from`). */
function resolveFrom(doc: SampleDoc): SampleDoc {
  if (!doc.from) return doc;
  const [slug, docSlug] = doc.from.split("/");
  const src = CONTRACT_FILES.find((c) => c.slug === slug)?.documents.find(
    (d) => d.docSlug === docSlug,
  );
  if (!src) throw new Error(`Seed: ${doc.docSlug} copies ${doc.from}, which does not exist`);
  return { ...src, ...doc, clauses: doc.clauses.length ? doc.clauses : src.clauses };
}

// ---------- Locating clauses in the text layer ----------

const squash = (s: string) => s.normalize("NFKC").replace(/\s+/g, "");

interface Located {
  page: number;
  start: number;
  end: number;
}

/**
 * Find a clause's text in the document's pages, ignoring whitespace (the text layer breaks lines).
 * Returns the page and offsets into the concatenated document text, or null when not found
 * (Arabic runs can come back from the text layer in a different order).
 */
export function locate(pageTexts: string[], needle: string): Located | null {
  const target = squash(needle).slice(0, 60);
  if (target.length < 8) return null;
  let offset = 0;
  for (let i = 0; i < pageTexts.length; i++) {
    const text = pageTexts[i] ?? "";
    // Map each non-space character of the page back to its offset.
    const map: number[] = [];
    let flat = "";
    for (let j = 0; j < text.length; j++) {
      const ch = text[j]!.normalize("NFKC");
      if (/\s/.test(ch)) continue;
      flat += ch;
      for (let k = 0; k < ch.length; k++) map.push(j);
    }
    const at = flat.indexOf(target);
    if (at >= 0) {
      const full = squash(needle);
      const endFlat = Math.min(at + full.length, map.length) - 1;
      return { page: i + 1, start: offset + map[at]!, end: offset + map[endFlat]! + 1 };
    }
    offset += text.length + 2; // pages are joined with "\n\n"
  }
  return null;
}

/** Letter pairs of a text, read both ways, ignoring spaces, punctuation and presentation forms. */
function letterPairs(s: string): Set<string> {
  const letters = [...s.normalize("NFKC")].filter((ch) => /[\p{L}\p{N}]/u.test(ch));
  const out = new Set<string>();
  for (let i = 0; i + 1 < letters.length; i++) {
    out.add(letters[i]! + letters[i + 1]!);
    out.add(letters[i + 1]! + letters[i]!);
  }
  return out;
}

/**
 * The page that best holds a clause when its text cannot be matched exactly. Chromium writes Arabic
 * to the text layer in visual order with presentation forms (05 §1), so compare letter pairs in both
 * directions. Returns null below 80% containment.
 */
export function bestPage(pageTexts: string[], needle: string): number | null {
  const want = letterPairs(needle);
  if (want.size < 6) return null;
  let best: { page: number; score: number } | null = null;
  pageTexts.forEach((text, i) => {
    const have = letterPairs(text);
    let hit = 0;
    for (const p of want) if (have.has(p)) hit++;
    const score = hit / want.size;
    if (!best || score > best.score) best = { page: i + 1, score };
  });
  const found = best as { page: number; score: number } | null;
  return found && found.score >= 0.8 ? found.page : null;
}

// ---------- Documents, pages, clauses ----------

interface DocBuild {
  docId: string;
  doc: SampleDoc;
  /** clause ref → clause row ids by language */
  clauseIds: Map<string, { en?: string; ar?: string }>;
  clauseRows: Map<string, Insert<typeof schema.clauses>>;
}

function scanPageText(doc: SampleDoc, n: number): string {
  const lines = doc.clauses
    .filter((c) => (c.page ?? 1) === n)
    .flatMap((c) => {
      const out: string[] = [];
      if (doc.layout !== "ar" && c.en) out.push(`${c.no} ${c.heading ?? ""}\n${c.en}`.trim());
      if (doc.layout !== "en" && c.ar)
        out.push(`${c.no} ${c.heading_ar ?? c.heading ?? ""}\n${c.ar}`.trim());
      return out;
    });
  if (lines.length) return lines.join("\n\n");
  return doc.layout === "ar"
    ? "(صفحة متروكة فارغة عمداً)"
    : "(This page is intentionally left blank.)";
}

async function buildDocument(
  plan: SeedPlan,
  ids: () => string,
  orgId: string,
  contractId: string | null,
  doc: SampleDoc,
  file: SeedFile,
  bytes: Uint8Array,
  boxes: BoxesFile | null,
  extra: Partial<Insert<typeof schema.documents>>,
): Promise<DocBuild> {
  const docId = ids();
  const isDocx = doc.format === "docx";
  let count: number | null;
  let pageRows: { text: string; words: PdfPage["words"] | null }[];
  if (isDocx) {
    // A .docx has no fixed pages; its text is kept as one page for the viewer's text panel.
    count = null;
    pageRows = [
      {
        text: scanPageText({ ...doc, clauses: doc.clauses.map((c) => ({ ...c, page: 1 })) }, 1),
        words: null,
      },
    ];
  } else {
    const layer = await readTextLayer(bytes);
    count = layer.count;
    pageRows = doc.scan
      ? Array.from({ length: layer.count }, (_, i) => ({
          text: scanPageText(doc, i + 1),
          words: null,
        }))
      : layer.pages.map((p) => ({ text: p.text, words: p.words }));
  }
  const textSource = isDocx ? "docx" : doc.scan ? "claude_ocr" : "text_layer";

  plan.documents.push({
    id: docId,
    orgId,
    contractId,
    kind: doc.kind,
    name: doc.name,
    filePath: file.key,
    fileName: file.fileName,
    mime: file.mime,
    sizeBytes: bytes.byteLength,
    pages: count,
    signedDate: doc.draft ? null : doc.date,
    effectiveDate: doc.effectiveDate ?? doc.date,
    language: layoutLang(doc),
    textSource,
    status: "ready",
    ...extra,
  });
  pageRows.forEach((p, i) =>
    plan.pages.push({
      id: ids(),
      orgId,
      documentId: docId,
      pageNo: i + 1,
      text: p.text,
      words: p.words,
      source: textSource,
      quality: {
        chars: p.text.length,
        arabicPresentationForms: [...p.text].filter((ch) => /[\uFB50-\uFDFF\uFE70-\uFEFF]/.test(ch))
          .length,
      },
    }),
  );

  const texts = pageRows.map((p) => p.text);
  const build: DocBuild = { docId, doc, clauseIds: new Map(), clauseRows: new Map() };
  let ord = 0;
  for (const c of doc.clauses) {
    const ref = clauseRef(c);
    const langs: ("en" | "ar")[] = [];
    if (doc.layout !== "ar" && c.en) langs.push("en");
    if (doc.layout !== "en" && c.ar) langs.push("ar");
    const entry: { en?: string; ar?: string } = {};
    for (const lang of langs) {
      const text = c[lang]!;
      const id = ids();
      entry[lang] = id;
      const at = doc.scan || isDocx ? null : locate(texts, text);
      const page = doc.scan || isDocx ? (c.page ?? 1) : (at?.page ?? bestPage(texts, text));
      const row: Insert<typeof schema.clauses> = {
        id,
        orgId,
        contractId,
        documentId: docId,
        ord: ord++,
        clauseNo: ref,
        heading: lang === "ar" ? (c.heading_ar ?? c.heading ?? null) : (c.heading ?? null),
        text,
        lang,
        topic: c.topic,
        pageFrom: page,
        pageTo: page,
        charStart: at?.start ?? null,
        charEnd: at?.end ?? null,
        boxes: boxesFor(boxes, ref, lang),
      };
      plan.clauses.push(row);
      build.clauseRows.set(id, row);
    }
    // Twins: link both ways; an Arabic twin the text layer could not place takes its English twin's page.
    if (entry.en && entry.ar) {
      const en = build.clauseRows.get(entry.en)!;
      const ar = build.clauseRows.get(entry.ar)!;
      en.pairClauseId = entry.ar;
      ar.pairClauseId = entry.en;
      ar.pageFrom ??= en.pageFrom;
      ar.pageTo ??= en.pageTo;
      en.pageFrom ??= ar.pageFrom;
      en.pageTo ??= ar.pageTo;
    }
    build.clauseIds.set(ref, entry);
  }
  return build;
}

// ---------- Extracted fields ----------

function valueColumns(
  def: FieldDef,
  value: unknown,
): Partial<Insert<typeof schema.extractedFields>> {
  const col = valueColumn(def.type);
  switch (col) {
    case "value_num":
      return { valueNum: String(value) };
    case "value_date":
      return { valueDate: String(value) };
    case "value_bool":
      return { valueBool: Boolean(value) };
    case "value_json":
      return { valueJson: value };
    default:
      return { valueText: String(value) };
  }
}

function fieldRows(
  plan: SeedPlan,
  ids: () => string,
  orgId: string,
  contractId: string,
  slug: string,
  docs: DocBuild[],
  expected: Record<string, ExpectedField>,
  parties: object,
) {
  const base = { orgId, contractId, setBy: "seed", isCurrent: true } as const;
  const rowFor = (b: DocBuild, clauseId: string) => {
    const c = b.clauseRows.get(clauseId)!;
    return { documentId: b.docId, clauseId, quote: c.text, page: c.pageFrom ?? null, lang: c.lang };
  };
  /** The document and clause the evidence map names for a field. */
  const cite = (key: string): { b: DocBuild; ids: { en?: string; ar?: string } } | null => {
    for (const b of docs) {
      const ref = b.doc.evidence?.[key];
      if (!ref) continue;
      const ids = b.clauseIds.get(ref);
      if (!ids)
        throw new Error(`Seed: ${slug} ${key} cites clause ${ref}, not in ${b.doc.docSlug}`);
      return { b, ids };
    }
    return null;
  };
  const prevailing = (lang: string | undefined) =>
    lang?.includes("Arabic prevails") ? "ar" : lang?.includes("English prevails") ? "en" : null;

  const entries: [string, ExpectedField][] = Object.entries(expected);
  // Fields the viewer shows that expected.json leaves implicit.
  const firstParties = docs[0]?.doc.clauses.find((c) => c.topic === "parties");
  if (firstParties) entries.unshift(["parties", { value: null, trust: "verified" }]);
  const lang = expected.contract_language?.value;
  const prev = prevailing(typeof lang === "string" ? lang : undefined);
  if (prev)
    entries.push([
      "prevailing_language",
      { value: prev, trust: expected.contract_language!.trust },
    ]);

  for (const [key, exp] of entries) {
    if (!isFieldKey(key)) throw new Error(`Seed: ${slug} has unknown field ${key}`);
    const def = getField(key);
    const unit = def.unit;
    const trust = exp.trust as Insert<typeof schema.extractedFields>["trust"];

    if (exp.found === false) {
      plan.extractedFields.push({
        ...base,
        id: ids(),
        fieldKey: key,
        unit,
        trust: "not_found",
        trustReason: ABSENCE_REASON[key] ?? "No such clause in the contract",
      });
      continue;
    }

    const at =
      key === "parties"
        ? { b: docs[0]!, ids: docs[0]!.clauseIds.get(clauseRef(firstParties!))! }
        : key === "prevailing_language"
          ? cite("contract_language")
          : cite(key);

    if (exp.conflict) {
      if (!at?.ids.en || !at.ids.ar)
        throw new Error(`Seed: ${slug} ${key} conflict needs a bilingual clause`);
      const group = ids();
      const reason =
        `Arabic says ${exp.conflict.ar} ${unit ?? ""}, English says ${exp.conflict.en} ${unit ?? ""}`
          .replace(/\s+/g, " ")
          .replace(/ ,/g, ",")
          .trim();
      for (const l of ["ar", "en"] as const) {
        plan.extractedFields.push({
          ...base,
          id: ids(),
          fieldKey: key,
          ...rowFor(at.b, at.ids[l]!),
          ...valueColumns(def, exp.conflict[l]),
          unit,
          confidence: CONFIDENCE.conflict,
          trust: "conflict",
          trustReason: reason,
          conflictGroup: group,
        });
      }
      continue;
    }

    const value = key === "parties" ? parties : exp.value;
    if (!at) {
      // A value that follows from a clause being absent ("No", "n/a", false): no quote to show.
      plan.extractedFields.push({
        ...base,
        id: ids(),
        fieldKey: key,
        ...valueColumns(def, value),
        unit,
        confidence: CONFIDENCE[trust] ?? null,
        trust,
        trustReason: ABSENCE_REASON[key] ?? null,
      });
      continue;
    }
    // Bilingual clause: read the English twin, unless the document's own language is Arabic only.
    const clauseId = at.ids.en ?? at.ids.ar!;
    plan.extractedFields.push({
      ...base,
      id: ids(),
      fieldKey: key,
      ...rowFor(at.b, clauseId),
      ...valueColumns(def, value),
      unit,
      confidence: CONFIDENCE[trust] ?? null,
      trust,
      trustReason:
        trust === "needs_review"
          ? (NEEDS_REVIEW_REASON[`${slug}.${key}`] ?? "Read with low confidence")
          : null,
    });
  }
}

// ---------- The plan ----------

export async function buildSeedPlan(opts: SeedOptions): Promise<SeedPlan> {
  const ids = opts.newId ?? (() => crypto.randomUUID());
  const orgId = ids();
  const plan: SeedPlan = {
    org: { id: orgId, slug: opts.orgSlug, name: EXPECTED.org },
    users: userRows(orgId, ids),
    vendors: [],
    vendorContacts: [],
    contracts: [],
    documents: [],
    pages: [],
    clauses: [],
    extractedFields: [],
    obligations: [],
    playbookRules: playbookRows(orgId, ids),
    kbDocuments: lawRows(orgId, ids),
    agents: agentRows(orgId, ids, opts.today),
    reports: reportRows(orgId, ids, opts.today),
    integrations: [],
    reminderRules: [],
  };
  if (opts.mode === "empty") return plan;

  plan.kbDocuments.push(...companyDocRows(orgId, ids));
  plan.integrations = integrationRows(orgId, ids);
  plan.reminderRules = reminderRuleRows(orgId, ids);

  const files = seedFiles(opts.orgSlug);
  const boxesOf = async (doc: SampleDoc): Promise<BoxesFile | null> => {
    const f = files.boxes.find((b) => b.fileName === boxesFileName(doc.docSlug));
    if (!f || !opts.readBoxes) return null;
    return parseBoxesFile(await opts.readBoxes(f).catch(() => null));
  };
  const fileFor = (name: string, list: SeedFile[]) => {
    const f = list.find((x) => x.fileName === name);
    if (!f) throw new Error(`Seed: no file ${name}`);
    return f;
  };

  // Vendors and contacts.
  const vendorIds = new Map<string, string>();
  for (const v of EXPECTED.vendors) {
    const id = ids();
    vendorIds.set(v.id, id);
    const sample = CONTRACT_FILES.find(
      (f) => EXPECTED.contracts.find((c) => c.slug === f.slug)?.vendor === v.id,
    );
    plan.vendors.push({
      id,
      orgId,
      name: v.name,
      nameAr: sample?.vendor_ar ?? null,
      nameNorm: normalizeVendorName(v.name),
      crNumber: v.cr,
      city: v.city,
      category: v.category,
      critical: v.critical,
      // One second apart in the prototype's order, so the Vendors screen lists them as the prototype does.
      createdAt: new Date(Date.parse(`${opts.today}T08:00:00Z`) + plan.vendors.length * 1000),
    });
    v.contacts.forEach((c, i) =>
      plan.vendorContacts.push({ id: ids(), orgId, vendorId: id, ...c, isPrimary: i === 0 }),
    );
  }

  // Contracts, their documents and values.
  const docsBySlug = new Map<string, DocBuild[]>();
  for (const c of EXPECTED.contracts) {
    const file: SampleFile | undefined = CONTRACT_FILES.find((f) => f.slug === c.slug);
    if (!file) throw new Error(`Seed: no samples/${c.slug}.json`);
    const vendor = EXPECTED.vendors.find((v) => v.id === c.vendor)!;
    const contractId = ids();
    const type = c.fields.contract_type?.value;
    const source = SOURCE[c.source];
    if (!source) throw new Error(`Seed: ${c.slug} has unknown source "${c.source}"`);
    plan.contracts.push({
      id: contractId,
      orgId,
      vendorId: vendorIds.get(c.vendor)!,
      title: c.title,
      type: typeof type === "string" ? type : "Other",
      department: c.department,
      ownerName: c.owner,
      ownerRole: c.ownerRole,
      source,
      slug: c.slug,
      // One second apart in the sample's order, so same-day events list in the prototype's order.
      createdAt: new Date(Date.parse(`${opts.today}T08:00:00Z`) + plan.contracts.length * 1000),
    });

    const lang = c.fields.contract_language?.value;
    const builds: DocBuild[] = [];
    for (const doc of file.documents) {
      const f = fileFor(`${doc.docSlug}.pdf`, files.contracts);
      const holdsLanguage = doc.evidence?.contract_language !== undefined;
      const prevailing =
        holdsLanguage && typeof lang === "string" && /Arabic prevails/.test(lang)
          ? "ar"
          : holdsLanguage && typeof lang === "string" && /English prevails/.test(lang)
            ? "en"
            : null;
      builds.push(
        await buildDocument(
          plan,
          ids,
          orgId,
          contractId,
          doc,
          f,
          await opts.readFile(f),
          await boxesOf(doc),
          { prevailingLanguage: prevailing },
        ),
      );
    }
    docsBySlug.set(c.slug, builds);

    const org = { name: EXPECTED.org, role: "client", cr: "1010100200" };
    const parties = [
      { ...org, name_ar: "مجموعة المدى" },
      { name: vendor.name, name_ar: file.vendor_ar ?? null, role: "vendor", cr: vendor.cr },
    ];
    fieldRows(plan, ids, orgId, contractId, c.slug, builds, c.fields, parties);
  }

  // Obligations o1–o11, each tied to the clause it cites ("Clause 7.1", "Schedule 2, 3.4", "Annex DPA 6.2").
  for (const o of EXPECTED.obligations) {
    const contract = plan.contracts.find((x) => x.slug === o.contract);
    const builds = docsBySlug.get(o.contract);
    if (!contract || !builds)
      throw new Error(`Seed: obligation ${o.id} names unknown contract ${o.contract}`);
    let clauseId: string | undefined;
    for (const b of builds) {
      const prefix = b.doc.citeAs ?? "Clause";
      const ref = o.clause.startsWith("Schedule")
        ? o.clause
        : o.clause.startsWith(`${prefix} `)
          ? o.clause.slice(prefix.length + 1)
          : null;
      const hit = ref ? b.clauseIds.get(ref) : undefined;
      if (hit) {
        clauseId = hit.en ?? hit.ar;
        break;
      }
    }
    if (!clauseId)
      throw new Error(`Seed: obligation ${o.id} cites ${o.clause}, not found in ${o.contract}`);
    const clause = plan.clauses.find((x) => x.id === clauseId)!;
    const type = OBLIGATION_TYPE[o.type];
    if (!type) throw new Error(`Seed: obligation ${o.id} has unknown type ${o.type}`);
    plan.obligations.push({
      id: ids(),
      orgId,
      contractId: contract.id!,
      clauseId,
      title: o.title,
      type,
      direction: o.dir === "theirs" ? "theirs" : "ours",
      ownerName: o.owner,
      dueDate: o.due,
      recurrence: o.recur,
      amount: o.amount === undefined ? null : String(o.amount),
      consequence: o.consequence,
      quote: clause.text,
      trust: "ai_read",
      doneAt: o.status === "done" ? new Date(`${o.due}T12:00:00+03:00`) : null,
    });
  }

  // The three pending documents (not yet filed under a contract).
  for (const p of EXPECTED.pending) {
    const sample = PENDING_FILES.flatMap((f) => f.documents).find((d) => d.fileName === p.name);
    if (!sample) throw new Error(`Seed: pending file "${p.name}" has no samples/extra entry`);
    const doc = resolveFrom(sample);
    const f = fileFor(p.name, files.pending);
    await buildDocument(
      plan,
      ids,
      orgId,
      null,
      doc,
      f,
      await opts.readFile(f),
      await boxesOf(doc),
      {
        status: "needs_review",
        statusReason: p.issue,
      },
    );
  }

  return plan;
}

/** Field keys the view pivots; used by the verifier. */
export const VIEW_FIELD_KEYS = FIELDS.map((f) => f.key).filter(
  (k) => !["parties", "prevailing_language", "liability_cap_basis"].includes(k),
);
