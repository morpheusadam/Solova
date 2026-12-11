/**
 * Shapes shared by quotations, invoices and contracts — used by the editor,
 * the totals calculator, the template view-model and the server.
 *
 * Dates travel as "yyyy-mm-dd" strings or Date objects; money as integer minor
 * units. Translations hold per-language overrides of free-text fields; a
 * missing translation falls back to the base text.
 */

export const DOC_LANGUAGES = ["EN", "TR", "AR"] as const;
export type DocLang = (typeof DOC_LANGUAGES)[number];

export const BILLING_CYCLES = [
  "ONE_TIME",
  "DAILY",
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "YEARLY",
  "EVERY_N_MONTHS",
  "ON_DEMAND",
] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const SECTION_KINDS = ["STANDARD", "RECURRING", "OPTIONAL"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

export const OPTION_RULES = ["ANY", "ONE"] as const;
export type OptionRule = (typeof OPTION_RULES)[number];

export const DOCUMENT_KINDS = ["QUOTATION", "INVOICE", "CONTRACT"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export type DateLike = Date | string | null | undefined;

/** { tr: { description: "…" }, ar: { … } } — keys are lower-case language codes. */
export type Translations<F extends string = string> = Partial<
  Record<"en" | "tr" | "ar", Partial<Record<F, string>>>
>;

export const LINE_TEXT_FIELDS = ["description", "details", "unit", "periodText"] as const;
export const SECTION_TEXT_FIELDS = ["title", "description"] as const;
export const DOC_TEXT_FIELDS = [
  "title",
  "subtitle",
  "subject",
  "notes",
  "terms",
  "footerNote",
] as const;

export type LineTextField = (typeof LINE_TEXT_FIELDS)[number];
export type SectionTextField = (typeof SECTION_TEXT_FIELDS)[number];
export type DocTextField = (typeof DOC_TEXT_FIELDS)[number];

export interface DocLine {
  id?: string;
  productId?: string | null;
  description: string;
  details?: string | null;
  unit?: string | null;
  quantity: number;
  unitPriceMinor: number;
  discountPct: number;
  cycle: BillingCycle;
  intervalCount: number;
  startDate?: DateLike;
  endDate?: DateLike;
  periodText?: string | null;
  isIncluded: boolean;
  taxEnabled: boolean;
  taxRatePct: number;
  /** Price is per branch: multiplied by the document's branch count. */
  perBranch?: boolean;
  translations?: Translations<LineTextField> | null;
}

export interface DocSection {
  id?: string;
  kind: SectionKind;
  title?: string | null;
  description?: string | null;
  optionRule: OptionRule;
  translations?: Translations<SectionTextField> | null;
  lines: DocLine[];
}

export interface DocText {
  title?: string | null;
  subtitle?: string | null;
  subject?: string | null;
  notes?: string | null;
  terms?: string | null;
  footerNote?: string | null;
  translations?: Translations<DocTextField> | null;
}

/** Workspace details printed on every document (from Settings). */
export interface BusinessProfile {
  name: string;
  legalName?: string | null;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  taxId?: string | null;
  taxOffice?: string | null;
  bankDetails?: string | null;
  accentColor: string;
}

export interface ClientProfile {
  name: string;
  legalName?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  taxId?: string | null;
  taxOffice?: string | null;
  contactName?: string | null;
  contactRole?: string | null;
}

/** Everything needed to print a quotation or an invoice. */
export interface SalesDocInput extends DocText {
  kind: "QUOTATION" | "INVOICE";
  number: string;
  status?: string | null;
  issueDate: DateLike;
  validUntil?: DateLike;
  dueDate?: DateLike;
  currencyCode: string;
  taxEnabled: boolean;
  /** Branches covered; empty prints per-branch prices as "… / branch". */
  branchCount?: number | null;
  sections: DocSection[];
  client: ClientProfile;
  /** Invoices: money received so far. */
  paidMinor?: number;
  /** Invoices generated from a quotation print its number. */
  quotationNumber?: string | null;
}

export interface ContractDocInput {
  kind: "CONTRACT";
  number: string;
  title: string;
  status?: string | null;
  startDate?: DateLike;
  endDate?: DateLike;
  signedAt?: DateLike;
  valueMinor?: number | null;
  monthlyAmountMinor?: number | null;
  billingPeriod?: string | null;
  currencyCode: string;
  /** Markdown clauses (base language) and per-language overrides. */
  body?: string | null;
  translations?: Translations<"title" | "body"> | null;
  client: ClientProfile;
  /** Branches the contract currently covers (prices per-branch lines). */
  branchCount?: number | null;
  /** Scope & fees, copied from the linked quotation when there is one. */
  quotation?: {
    number: string;
    taxEnabled: boolean;
    sections: DocSection[];
  } | null;
}

export type DocumentInput = SalesDocInput | ContractDocInput;

/** Picks a translated text field, falling back to the base value. */
export function pickText<F extends string>(
  base: string | null | undefined,
  translations: Translations<F> | null | undefined,
  field: F,
  lang: DocLang,
): string {
  const key = lang.toLowerCase() as "en" | "tr" | "ar";
  const translated = translations?.[key]?.[field];
  if (translated && translated.trim()) return translated;
  return base ?? "";
}

/** Normalises a date-ish value to "yyyy-mm-dd" (or "" when empty). */
export function toDateInput(value: DateLike): string {
  if (!value) return "";
  if (typeof value === "string") return value.slice(0, 10);
  if (Number.isNaN(value.getTime())) return "";
  // Dates from @db.Date columns are UTC midnight.
  return value.toISOString().slice(0, 10);
}

/** Parses "yyyy-mm-dd" (or a Date) as a UTC-midnight Date. */
export function toUtcDate(value: DateLike): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}
