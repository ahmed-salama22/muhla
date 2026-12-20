// Checks that every expected value appears in the clause its evidence map cites (T3 "Done when"),
// that "not found" fields really have no such clause, and that obligations cite real clauses.
// Matching is by type: dates (Gregorian in English or Arabic, or the Umm al-Qura Hijri equivalent), money,
// percentages and counts exactly; summaries by every number they contain plus key terms (English or Arabic).
import { FIELDS, type FieldDef } from "../../src/lib/fields";
import type { Clause, ExpectedField, SampleDoc, SampleFile } from "./types";

const EN_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const AR_MONTHS = [
  ["يناير"],
  ["فبراير"],
  ["مارس"],
  ["أبريل", "إبريل"],
  ["مايو"],
  ["يونيو"],
  ["يوليو"],
  ["أغسطس"],
  ["سبتمبر"],
  ["أكتوبر"],
  ["نوفمبر"],
  ["ديسمبر"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pad = (n: number) => String(n).padStart(2, "0");

export function clauseId(c: Clause): string {
  return c.schedule ? `Schedule ${c.schedule}, ${c.no}` : c.no;
}

export function citeLabel(doc: SampleDoc, c: Clause): string {
  if (c.schedule) return `Schedule ${c.schedule}, ${c.no}`;
  return `${doc.citeAs ?? "Clause"} ${c.no}`;
}

export function clauseText(c: Clause): string {
  return [c.heading, c.en, c.heading_ar, c.ar].filter(Boolean).join("\n");
}

/** Umm al-Qura Hijri date for an ISO date, as day, month, year. */
export function toHijri(iso: string): { d: number; m: number; y: number } {
  const f = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const parts = Object.fromEntries(
    f.formatToParts(new Date(`${iso}T00:00:00Z`)).map((p) => [p.type, p.value]),
  );
  return { d: Number(parts.day), m: Number(parts.month), y: Number(parts.year) };
}

/** Every way the documents may write an ISO date. */
export function datePatterns(iso: string): RegExp[] {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const h = toHijri(iso);
  const nb = "(?<![\\d/])";
  const na = "(?![\\d/])";
  return [
    new RegExp(`${nb}${d}(st|nd|rd|th)? ${EN_MONTHS[m - 1]} ${y}`),
    new RegExp(`${nb}${d} ${EN_MONTHS[m - 1]!.slice(0, 3)} ${y}`),
    new RegExp(`${nb}0?${d}/0?${m}/${y}${na}`),
    ...AR_MONTHS[m - 1]!.map((name) => new RegExp(`${nb}${d} ${name} ${y}`)),
    new RegExp(`${nb}0?${h.d}/0?${h.m}/${h.y}${na}`),
    new RegExp(`${nb}${h.y}/${pad(h.m)}/${pad(h.d)}${na}`),
  ];
}

export function moneyPattern(n: number): RegExp {
  return new RegExp(`(?<![\\d.]|\\d,)${esc(n.toLocaleString("en-US"))}(?!\\d|[,.]\\d)`);
}
export function percentPattern(n: number): RegExp {
  return new RegExp(`(?<![\\d.])${esc(String(n))}\\s?[%٪]`);
}
export function countPattern(n: number): RegExp {
  return new RegExp(`(?<![\\d.]|\\d,)${esc(String(n))}(?!\\d|[,.]\\d|\\s?[%٪])`);
}

// Key terms: if the expected text has the term (left), the clause must match (right), in English or Arabic.
const GLOSSARY: [RegExp, RegExp][] = [
  [
    /monthly|each month|per month|a month/i,
    /monthly|each month|per month|a month|شهري|شهرياً|شهرية|كل شهر|الشهر/i,
  ],
  [/quarterly/i, /quarterly|each quarter|ربع سنوي|ربع سنوية|كل ثلاثة أشهر/i],
  [/annually/i, /annually|each year|yearly|سنوياً|سنوي/i],
  [/in advance/i, /in advance|مقدماً|مقدما/i],
  [/invoice/i, /invoice|فاتورة|الفاتورة/i],
  [/instalment/i, /instal+ments?|أقساط/i],
  [/\bfour\b/i, /\bfour\b|\(4\)|أربعة|أربع/i],
  [/milestone/i, /milestone|مراحل|المراحل|مرحلة/i],
  [/retention/i, /retention|محتجز|محتجزة|المحتجز/i],
  [/convenience/i, /convenience|without cause|for any reason|دون إبداء|لأي سبب/i],
  [/breach/i, /breach|إخلال|الإخلال/i],
  [/cure/i, /cure|remedy|معالجة|تصحيح/i],
  [/default/i, /default|إخلال|تقصير/i],
  [/warning/i, /warning|إنذار/i],
  [/break option/i, /break option|الإنهاء المبكر/i],
  [/one-time/i, /\bonce\b|one-time|مرة واحدة/i],
  [/expiry/i, /expiry|expires|انتهاء/i],
  [/quote/i, /quot(e|ation)|عرض سعر|عروض أسعار/i],
  [/renewal/i, /renew|تجديد|التجديد/i],
  [/patrol/i, /patrol|الدوريات|دوريات/i],
  [/coverage/i, /coverage|تغطية/i],
  [/service credit/i, /service credit|خصم الخدمة|خصماً|خصم/i],
  [/uptime/i, /uptime|availability/i],
  [/notice/i, /notice|إشعار|إخطار/i],
  [/surviv/i, /surviv|يستمر|تظل|تبقى/i],
  [/confidential/i, /confidential|السرية/i],
  [/either party/i, /either party|أي من الطرفين|لأي من الطرفين/i],
  [/\bfees?\b/i, /\bfees?\b|رسوم|الأتعاب|المقابل/i],
  [/\bclaim/i, /\bclaim|مطالبة|المطالبة/i],
];
const NEGATION = /neither party may|may not|no right to|shall not be entitled|لا يجوز|لا يحق/i;
const CONVENIENCE = GLOSSARY.find(([k]) => k.source === "convenience")![1];

const TYPE_PATTERNS: Record<string, RegExp> = {
  "Master services agreement": /master services agreement|اتفاقية خدمات رئيسية/i,
  "Services agreement": /services agreement|اتفاقية (تقديم )?خدمات|عقد (تقديم )?خدمات/i,
  Lease: /\blease\b|عقد (ال)?إيجار/i,
  "Insurance policy": /insurance policy|وثيقة تأمين/i,
  "SaaS subscription": /subscription agreement|software[- ]as[- ]a[- ]service/i,
  "Works contract": /works contract|عقد (تنفيذ )?(ال)?أعمال/i,
  NDA: /non-disclosure agreement|اتفاقية عدم إفصاح/i,
};
const PERSONAL_DATA = /personal data|البيانات الشخصية|بيانات شخصية/i;
const LIABILITY_CAP =
  /limitation of liability|liability .{0,40}(limited|cap)|cap on liability|حدود المسؤولية|تحديد المسؤولية|سقف المسؤولية/i;

function numbersIn(s: string): string[] {
  return [...s.matchAll(/\d+(?:\.\d+)?%?/g)].map((m) => m[0]);
}

/** Errors for one value against the text of the clause that cites it. */
export function checkValue(def: FieldDef, exp: ExpectedField, clause: Clause): string[] {
  const text = clauseText(clause);
  const errs: string[] = [];
  const need = (re: RegExp, what: string) => {
    if (!re.test(text)) errs.push(`${what} not in clause ${clauseId(clause)}`);
  };
  if (def.topic !== clause.topic && !(def.key === "personal_data" && clause.topic === "scope")) {
    errs.push(`clause ${clauseId(clause)} has topic ${clause.topic}, field needs ${def.topic}`);
  }
  if (exp.conflict) {
    if (!countPattern(exp.conflict.en).test(clause.en ?? ""))
      errs.push(`English text lacks ${exp.conflict.en}`);
    if (!countPattern(exp.conflict.ar).test(clause.ar ?? ""))
      errs.push(`Arabic text lacks ${exp.conflict.ar}`);
    return errs;
  }
  const v = exp.value;
  switch (def.type) {
    case "date": {
      const pats = datePatterns(String(v));
      if (!pats.some((p) => p.test(text)))
        errs.push(`date ${String(v)} not in clause ${clauseId(clause)}`);
      break;
    }
    case "num": {
      const n = Number(v);
      if (def.unit === "SAR") need(moneyPattern(n), `amount ${n.toLocaleString("en-US")}`);
      else if (def.unit === "%") need(percentPattern(n), `${n}%`);
      else need(countPattern(n), `${n} ${def.unit ?? ""}`.trim());
      break;
    }
    case "bool": {
      if (def.key === "auto_renew") {
        need(
          v
            ? /renews? automatically|automatically renew|يتجدد[^.]*تلقائي/i
            : /not (be )?renew|shall not renew|no automatic renewal|does not renew|لا يتجدد|دون تجديد|غير قابل للتجديد/i,
          v ? "automatic renewal" : "no renewal",
        );
      } else if (def.key === "termination_for_convenience") {
        if (v) need(CONVENIENCE, "termination for convenience");
        else if (CONVENIENCE.test(text) && !NEGATION.test(text))
          errs.push(`clause ${clauseId(clause)} allows termination for convenience`);
      } else if (def.key === "personal_data") {
        if (v) need(PERSONAL_DATA, "personal data");
      }
      break;
    }
    case "text": {
      const s = String(v);
      if (def.key === "contract_type")
        need(TYPE_PATTERNS[s] ?? new RegExp(esc(s), "i"), `type "${s}"`);
      else if (def.key === "governing_law")
        need(/Kingdom of Saudi Arabia|المملكة العربية السعودية/, "Saudi law");
      else if (def.key === "contract_language") {
        if (/Arabic/.test(s)) need(/Arabic|العربية/, "Arabic");
        if (/English/.test(s)) need(/English|الإنجليزية/, "English");
        if (/prevail/.test(s)) need(/prevail|المعتمد|يُعتد|يعتد|يسود/, "prevailing language");
      } else if (def.key === "data_protection") {
        need(PERSONAL_DATA, "personal data protection");
      } else {
        for (const num of numbersIn(s)) {
          const p = num.endsWith("%")
            ? percentPattern(Number(num.slice(0, -1)))
            : countPattern(Number(num));
          need(p, `"${num}"`);
        }
        for (const [key, re] of GLOSSARY) if (key.test(s)) need(re, `term "${key.source}"`);
        if (/^No /.test(s)) need(NEGATION, "negation");
      }
      break;
    }
    case "json":
      break;
  }
  return errs;
}

export interface Located {
  doc: SampleDoc;
  clause: Clause;
}

export function indexFamily(file: SampleFile): { byId: Map<string, Located[]>; all: Located[] } {
  const byId = new Map<string, Located[]>();
  const all: Located[] = [];
  for (const doc of file.documents)
    for (const clause of doc.clauses) {
      const l = { doc, clause };
      all.push(l);
      const id = `${doc.docSlug}#${clauseId(clause)}`;
      byId.set(id, [...(byId.get(id) ?? []), l]);
    }
  return { byId, all };
}

const ABSENT_TOPIC: Record<string, string> = {
  data_protection: "data_protection",
  payment_terms: "payment",
  liability_cap_amount: "liability",
};

/** All problems with one contract family; empty when every value is backed by its clause. */
export function checkFamily(
  file: SampleFile,
  expected: Record<string, ExpectedField>,
  obligations: { id: string; clause: string; consequence?: string }[] = [],
): string[] {
  const errs: string[] = [];
  const { byId, all } = indexFamily(file);
  const defs = new Map(FIELDS.map((f) => [f.key as string, f as FieldDef]));

  for (const [id, list] of byId) if (list.length > 1) errs.push(`duplicate clause ${id}`);
  for (const doc of file.documents) {
    if (doc.scan && !doc.from) {
      const pages = doc.pages ?? 0;
      for (const c of doc.clauses)
        if (!c.page || c.page < 1 || c.page > pages)
          errs.push(`${doc.docSlug}: clause ${clauseId(c)} needs a page 1–${pages}`);
    }
    for (const c of doc.clauses) {
      const needAr = doc.layout !== "en";
      const needEn = doc.layout !== "ar";
      if (needAr && !c.ar) errs.push(`${doc.docSlug}: clause ${clauseId(c)} has no Arabic text`);
      if (needEn && !c.en) errs.push(`${doc.docSlug}: clause ${clauseId(c)} has no English text`);
    }
  }

  // Which document cites each field.
  const cited = new Map<string, Located>();
  for (const doc of file.documents)
    for (const [key, id] of Object.entries(doc.evidence ?? {})) {
      if (!defs.has(key)) errs.push(`${doc.docSlug}: evidence for unknown field ${key}`);
      if (!(key in expected))
        errs.push(`${doc.docSlug}: evidence for ${key}, which has no expected value`);
      if (cited.has(key)) errs.push(`${key}: cited by two documents`);
      const hit = byId.get(`${doc.docSlug}#${id}`)?.[0];
      if (!hit) errs.push(`${doc.docSlug}: evidence ${key} → clause ${id}, which does not exist`);
      else cited.set(key, hit);
    }

  for (const [key, exp] of Object.entries(expected)) {
    const def = defs.get(key);
    if (!def) {
      errs.push(`expected field ${key} is not in the field registry`);
      continue;
    }
    const v = exp.value;
    const absent =
      exp.found === false ||
      v === "n/a" ||
      (key === "data_protection" && v === "No") ||
      (key === "personal_data" && v === false);
    const hit = cited.get(key);
    if (absent) {
      if (hit)
        errs.push(
          `${key}: expected absent/not found, but evidence cites clause ${clauseId(hit.clause)}`,
        );
      const topic = ABSENT_TOPIC[key];
      if (topic) {
        const clash = all.find((l) => l.clause.topic === topic);
        if (clash)
          errs.push(
            `${key}: expected none, but ${clash.doc.docSlug} has a ${topic} clause ${clauseId(clash.clause)}`,
          );
      }
      if (key === "liability_cap_amount") {
        const clash = all.find((l) => LIABILITY_CAP.test(clauseText(l.clause)));
        if (clash)
          errs.push(
            `liability cap expected not found, but ${clash.doc.docSlug} ${clauseId(clash.clause)} mentions one`,
          );
      }
      continue;
    }
    if (!hit) {
      errs.push(`${key}: no evidence clause`);
      continue;
    }
    for (const e of checkValue(def, exp, hit.clause))
      errs.push(`${key} (${hit.doc.docSlug}): ${e}`);
  }

  for (const o of obligations) {
    const hits = all.filter((l) => citeLabel(l.doc, l.clause) === o.clause);
    if (hits.length !== 1) {
      errs.push(`obligation ${o.id}: "${o.clause}" matches ${hits.length} clauses`);
      continue;
    }
    const text = clauseText(hits[0]!.clause);
    for (const num of numbersIn(o.consequence ?? "")) {
      const p = num.endsWith("%")
        ? percentPattern(Number(num.slice(0, -1)))
        : countPattern(Number(num));
      if (!p.test(text)) errs.push(`obligation ${o.id}: consequence "${num}" not in ${o.clause}`);
    }
  }
  return errs;
}
