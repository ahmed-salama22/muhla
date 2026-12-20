// Field registry (03-DATA-MODEL §Field registry): the fixed list of fields Extract fills.
// Used by the extraction schema, the viewer, Compare and Reports. Keep it in step with 03.

export type FieldType = "text" | "num" | "date" | "bool" | "json";
export type ViewerGroup = "Terms" | "Renewal" | "Financials" | "Risk and protections";
export type ClauseTopic =
  | "parties"
  | "term"
  | "renewal"
  | "break_option"
  | "fees"
  | "payment"
  | "price_increase"
  | "guarantee"
  | "liability"
  | "termination"
  | "data_protection"
  | "sla"
  | "governing_law"
  | "language";

export interface FieldDef {
  key: string;
  /** Viewer label; null for fields used only by code (Check, playbook). */
  label: string | null;
  type: FieldType;
  unit: "SAR" | "days" | "months" | "%" | null;
  topic: ClauseTopic;
  /** Viewer group; null when the field is not shown in the viewer. */
  group: ViewerGroup | null;
  /** Key in prototype/data.js (and the eval's expected values); null when there is none. */
  protoKey: string | null;
}

export const FIELDS = [
  {
    key: "parties",
    label: "Parties",
    type: "json",
    unit: null,
    topic: "parties",
    group: "Terms",
    protoKey: "vendor",
  },
  {
    key: "contract_type",
    label: "Type",
    type: "text",
    unit: null,
    topic: "parties",
    group: "Terms",
    protoKey: "type",
  },
  {
    key: "start_date",
    label: "Start date",
    type: "date",
    unit: null,
    topic: "term",
    group: "Terms",
    protoKey: "start",
  },
  {
    key: "end_date",
    label: "End date",
    type: "date",
    unit: null,
    topic: "term",
    group: "Terms",
    protoKey: "end",
  },
  {
    key: "governing_law",
    label: "Governing law",
    type: "text",
    unit: null,
    topic: "governing_law",
    group: "Terms",
    protoKey: "law",
  },
  {
    key: "contract_language",
    label: "Language",
    type: "text",
    unit: null,
    topic: "language",
    group: "Terms",
    protoKey: "language",
  },
  {
    key: "prevailing_language",
    label: null,
    type: "text",
    unit: null,
    topic: "language",
    group: null,
    protoKey: null,
  },
  {
    key: "auto_renew",
    label: "Auto-renewal",
    type: "bool",
    unit: null,
    topic: "renewal",
    group: "Renewal",
    protoKey: "autoRenew",
  },
  {
    key: "renewal_term_months",
    label: "Auto-renewal",
    type: "num",
    unit: "months",
    topic: "renewal",
    group: "Renewal",
    protoKey: "renewalTerm",
  },
  // notice: AR value maps to `notice`, EN value to `noticeAlt` in the prototype.
  {
    key: "notice_days",
    label: "Notice period",
    type: "num",
    unit: "days",
    topic: "renewal",
    group: "Renewal",
    protoKey: "notice",
  },
  {
    key: "break_option_from",
    label: "Break option",
    type: "date",
    unit: null,
    topic: "break_option",
    group: "Renewal",
    protoKey: "breakFrom",
  },
  {
    key: "break_option_to",
    label: "Break option",
    type: "date",
    unit: null,
    topic: "break_option",
    group: "Renewal",
    protoKey: "breakTo",
  },
  {
    key: "annual_value",
    label: "Value",
    type: "num",
    unit: "SAR",
    topic: "fees",
    group: "Financials",
    protoKey: "annual",
  },
  {
    key: "total_value",
    label: "Value",
    type: "num",
    unit: "SAR",
    topic: "fees",
    group: "Financials",
    protoKey: "annual",
  },
  {
    key: "payment_terms",
    label: "Payment",
    type: "text",
    unit: null,
    topic: "payment",
    group: "Financials",
    protoKey: "payment",
  },
  {
    key: "price_increase_pct",
    label: "Price increase",
    type: "num",
    unit: "%",
    topic: "price_increase",
    group: "Financials",
    protoKey: "increase",
  },
  {
    key: "price_increase_cap_pct",
    label: "Price increase",
    type: "num",
    unit: "%",
    topic: "price_increase",
    group: "Financials",
    protoKey: "increaseCap",
  },
  {
    key: "guarantee_amount",
    label: "Guarantee",
    type: "num",
    unit: "SAR",
    topic: "guarantee",
    group: "Financials",
    protoKey: "guarantee",
  },
  {
    key: "guarantee_expiry",
    label: "Guarantee expires",
    type: "date",
    unit: null,
    topic: "guarantee",
    group: "Financials",
    protoKey: "guaranteeExpiry",
  },
  {
    key: "liability_cap_amount",
    label: "Liability cap",
    type: "num",
    unit: "SAR",
    topic: "liability",
    group: "Risk and protections",
    protoKey: "cap",
  },
  {
    key: "liability_cap_basis",
    label: "Liability cap",
    type: "text",
    unit: null,
    topic: "liability",
    group: "Risk and protections",
    protoKey: null,
  },
  {
    key: "termination_summary",
    label: "Termination",
    type: "text",
    unit: null,
    topic: "termination",
    group: "Risk and protections",
    protoKey: "termination",
  },
  {
    key: "termination_for_convenience",
    label: null,
    type: "bool",
    unit: null,
    topic: "termination",
    group: null,
    protoKey: null,
  },
  {
    key: "data_protection",
    label: "Data protection",
    type: "text",
    unit: null,
    topic: "data_protection",
    group: "Risk and protections",
    protoKey: "dp",
  },
  {
    key: "personal_data",
    label: null,
    type: "bool",
    unit: null,
    topic: "data_protection",
    group: null,
    protoKey: "personalData",
  },
  {
    key: "sla_summary",
    label: "Service levels",
    type: "text",
    unit: null,
    topic: "sla",
    group: "Risk and protections",
    protoKey: "sla",
  },
] as const satisfies readonly FieldDef[];

export type FieldKey = (typeof FIELDS)[number]["key"];

export const FIELD_KEYS = FIELDS.map((f) => f.key) as readonly FieldKey[];

const BY_KEY = new Map<string, FieldDef>(FIELDS.map((f) => [f.key, f]));

export function isFieldKey(key: string): key is FieldKey {
  return BY_KEY.has(key);
}

export function getField(key: FieldKey): FieldDef {
  return BY_KEY.get(key)!;
}

/** Which extracted_fields column holds a value of this type. */
export function valueColumn(
  type: FieldType,
): "value_text" | "value_num" | "value_date" | "value_bool" | "value_json" {
  return (
    {
      text: "value_text",
      num: "value_num",
      date: "value_date",
      bool: "value_bool",
      json: "value_json",
    } as const
  )[type];
}

export const VIEWER_GROUPS: readonly ViewerGroup[] = [
  "Terms",
  "Renewal",
  "Financials",
  "Risk and protections",
];
