import { marked } from "marked";

import { computeLine, computeTotals, lineIsTaxed } from "./calc";
import {
  allPricesNote,
  branchCountText,
  currencyShort,
  cycleLabel,
  formatDocAmount,
  formatDocDate,
  formatDocDateRange,
  formatPct,
  formatQuantity,
  intlLocale,
  isRtl,
  labelsFor,
  optionMarker,
  priceSuffix,
  startingFrom,
  type DocLabels,
} from "./i18n";
import {
  type BusinessProfile,
  type ClientProfile,
  type ContractDocInput,
  type DocLang,
  type DocSection,
  type DocumentInput,
  pickText,
  type SalesDocInput,
} from "./types";

/**
 * Turns a document into the plain object templates render ("the context").
 * Every printed string is already translated and formatted, so templates stay
 * logic-free: {{doc.number}}, {{#each sections}}…{{/each}}, {{totals.total}}.
 *
 * The designer's variable reference is generated from SAMPLE contexts built
 * with these same functions, so what it lists is always what exists.
 */

export interface LineView {
  marker: string;
  description: string;
  details: string;
  period: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  discount: string;
  hasDiscount: boolean;
  taxRate: string;
  isTaxed: boolean;
  tax: string;
  /** Net amount with its cycle suffix, or the word "Included". */
  amount: string;
  total: string;
  isIncluded: boolean;
  isRecurring: boolean;
  cycle: string;
  isPerBranch: boolean;
  /** "5 branches × 100" when the branch count is known. */
  branchNote: string;
}

export interface SectionView {
  index: number;
  kind: string;
  isStandard: boolean;
  isRecurring: boolean;
  isOptional: boolean;
  title: string;
  description: string;
  /** Option-rule sentence for optional sections. */
  note: string;
  showPeriod: boolean;
  showQuantity: boolean;
  showDiscount: boolean;
  showTax: boolean;
  /** Columns in the table, for colspan in total rows. */
  columnCount: number;
  /** True on the last STANDARD section — templates print totals after it. */
  showTotalsAfter: boolean;
  subtotal: string;
  lines: LineView[];
}

export interface TotalsView {
  hasLines: boolean;
  hasDiscount: boolean;
  hasTax: boolean;
  gross: string;
  discount: string;
  subtotal: string;
  tax: string;
  total: string;
  taxes: { label: string; base: string; amount: string }[];
  recurring: { label: string; amount: string }[];
  hasRecurring: boolean;
  paid: string;
  balance: string;
  hasPayments: boolean;
  totalMinor: number;
  /** Per-branch lines without a branch count: totals read "… + 100 / branch". */
  branchesOpen: boolean;
  branchNote: string;
}

export interface DocumentContext {
  lang: string;
  dir: "rtl" | "ltr";
  isRtl: boolean;
  locale: string;
  t: DocLabels;
  brand: { color: string };
  business: BusinessProfile & { displayName: string };
  client: ClientProfile & { displayName: string; addressLines: string[]; contactLine: string };
  doc: Record<string, string | boolean | number>;
  sections: SectionView[];
  hasSections: boolean;
  totals: TotalsView;
  /** Contracts only: clauses rendered from Markdown. */
  bodyHtml?: string;
}

function clientView(client: ClientProfile) {
  const addressLines = [
    client.address,
    [client.city, client.country].filter(Boolean).join(", "),
  ].filter((x): x is string => Boolean(x && x.trim()));
  const contactLine = [client.phone, client.email].filter(Boolean).join(" · ");
  return {
    ...client,
    displayName: client.legalName?.trim() || client.name,
    addressLines,
    contactLine,
  };
}

function periodText(line: DocSection["lines"][number], lang: DocLang): string {
  const custom = pickText(line.periodText, line.translations, "periodText", lang);
  if (custom) return custom;
  const isRecurring = line.cycle !== "ONE_TIME" && line.cycle !== "ON_DEMAND";
  if (!isRecurring && line.startDate && line.endDate) {
    return formatDocDateRange(line.startDate, line.endDate, lang);
  }
  const base = cycleLabel(line.cycle, line.intervalCount, lang);
  if (isRecurring && line.startDate) {
    const sep = lang === "AR" ? "، " : ", ";
    return `${base}${sep}${startingFrom(formatDocDate(line.startDate, lang), lang)}`;
  }
  return base;
}

export function buildSections(
  sections: DocSection[],
  opts: { lang: DocLang; currency: string; taxEnabled: boolean; t: DocLabels; branchCount?: number | null },
): SectionView[] {
  const { lang, currency, taxEnabled, t, branchCount } = opts;
  const branchesKnown = Boolean(branchCount && branchCount > 0);
  const money = (minor: number) => formatDocAmount(minor, currency, lang);
  const lastStandard = sections.map((s) => s.kind).lastIndexOf("STANDARD");

  return sections
    .map((section, index): SectionView => {
      const lines = section.lines.map((line, i): LineView => {
        const a = computeLine(line, taxEnabled, branchCount);
        const isRecurring = line.cycle !== "ONE_TIME";
        const isPerBranch = Boolean(line.perBranch) && !line.isIncluded;
        const perBranchOpen = isPerBranch && !branchesKnown;
        const suffix = priceSuffix(
          line.cycle,
          pickText(line.unit, line.translations, "unit", lang),
          lang,
        );
        const amount = line.isIncluded
          ? t.included
          : `${money(a.netMinor)}${perBranchOpen ? ` / ${t.branch}` : ""}${suffix ? ` ${suffix}` : ""}`;
        const perBranchUnit = computeLine(line, taxEnabled, 1).netMinor;
        return {
          marker: section.kind === "OPTIONAL" ? optionMarker(i, lang) : String(i + 1),
          description: pickText(line.description, line.translations, "description", lang),
          details: pickText(line.details, line.translations, "details", lang),
          period: periodText(line, lang),
          quantity: formatQuantity(line.quantity, lang),
          unit: pickText(line.unit, line.translations, "unit", lang),
          unitPrice: line.isIncluded ? "—" : money(line.unitPriceMinor),
          discount: line.discountPct > 0 ? formatPct(line.discountPct, lang) : "",
          hasDiscount: line.discountPct > 0 && !line.isIncluded,
          taxRate: lineIsTaxed(line, taxEnabled) ? formatPct(line.taxRatePct, lang) : "—",
          isTaxed: lineIsTaxed(line, taxEnabled),
          tax: money(a.taxMinor),
          amount,
          total: line.isIncluded ? t.included : money(a.totalMinor),
          isIncluded: line.isIncluded,
          isRecurring,
          cycle: cycleLabel(line.cycle, line.intervalCount, lang),
          isPerBranch,
          branchNote:
            isPerBranch && branchesKnown
              ? `${branchCountText(branchCount!, lang)} × ${money(perBranchUnit)}`
              : "",
        };
      });

      const showQuantity = section.lines.some((l) => l.quantity !== 1);
      const showDiscount = lines.some((l) => l.hasDiscount);
      const showTax = lines.some((l) => l.isTaxed);
      const defaultTitle =
        section.kind === "RECURRING"
          ? t.recurringCharges
          : section.kind === "OPTIONAL"
            ? t.optionalServices
            : "";
      const title = pickText(section.title, section.translations, "title", lang);
      const subtotal = section.lines.reduce(
        (s, l) => s + computeLine(l, taxEnabled, branchCount).netMinor,
        0,
      );

      return {
        index,
        kind: section.kind,
        isStandard: section.kind === "STANDARD",
        isRecurring: section.kind === "RECURRING",
        isOptional: section.kind === "OPTIONAL",
        title: section.title === null || section.title === undefined ? defaultTitle : title,
        description: pickText(section.description, section.translations, "description", lang),
        note:
          section.kind === "OPTIONAL"
            ? section.optionRule === "ONE"
              ? t.optionsOne
              : t.optionsAny
            : "",
        showPeriod: true,
        showQuantity,
        showDiscount,
        showTax,
        columnCount: 3 + 1 + (showQuantity ? 2 : 0) + (showDiscount ? 1 : 0) + (showTax ? 1 : 0),
        showTotalsAfter: index === lastStandard,
        subtotal: money(subtotal),
        lines,
      };
    })
    .filter((s) => s.lines.length > 0);
}

function totalsView(
  sections: DocSection[],
  opts: {
    lang: DocLang;
    currency: string;
    taxEnabled: boolean;
    t: DocLabels;
    paidMinor?: number;
    branchCount?: number | null;
  },
): TotalsView {
  const { lang, currency, taxEnabled, t, branchCount } = opts;
  const totals = computeTotals(sections, taxEnabled, branchCount);
  // Without a branch count, split each figure into its fixed part and its
  // per-branch part: priced for 1 and for 2 branches, the difference is
  // what one branch adds.
  const two = totals.branchesOpen ? computeTotals(sections, taxEnabled, 2) : null;
  const plain = (minor: number) => formatDocAmount(minor, currency, lang);
  const split = (one: number, twice: number | undefined) => {
    if (twice === undefined) return plain(one);
    const perBranch = twice - one;
    const fixed = one - perBranch;
    if (perBranch === 0) return plain(one);
    const tail = `${plain(perBranch)} / ${t.branch}`;
    return fixed === 0 ? tail : `${plain(fixed)} + ${tail}`;
  };
  const money = plain;
  const paid = opts.paidMinor ?? 0;
  return {
    hasLines: sections.some((s) => s.kind === "STANDARD" && s.lines.length > 0),
    hasDiscount: totals.discountMinor > 0,
    hasTax: totals.taxes.length > 0,
    gross: split(totals.grossMinor, two?.grossMinor),
    discount: split(totals.discountMinor, two?.discountMinor),
    subtotal: split(totals.subtotalMinor, two?.subtotalMinor),
    tax: split(totals.taxMinor, two?.taxMinor),
    total: split(totals.totalMinor, two?.totalMinor),
    taxes: totals.taxes.map((b) => {
      const other = two?.taxes.find((x) => x.ratePct === b.ratePct);
      return {
        label: `${t.taxShort} ${formatPct(b.ratePct, lang)}`,
        base: split(b.baseMinor, other?.baseMinor),
        amount: split(b.taxMinor, other?.taxMinor),
      };
    }),
    recurring: totals.recurring.map((r) => ({
      label: cycleLabel(r.cycle, r.intervalCount, lang),
      amount: `${money(r.totalMinor)}${r.perBranch ? ` / ${t.branch}` : ""}`,
    })),
    hasRecurring: totals.recurring.length > 0,
    paid: money(paid),
    balance: money(Math.max(totals.totalMinor - paid, 0)),
    hasPayments: paid > 0,
    totalMinor: totals.totalMinor,
    branchesOpen: totals.branchesOpen,
    branchNote: totals.branchesOpen ? t.branchesOpenNote : "",
  };
}

function businessView(business: BusinessProfile) {
  return { ...business, displayName: business.legalName?.trim() || business.name };
}

function salesContext(
  input: SalesDocInput,
  business: BusinessProfile,
  lang: DocLang,
): DocumentContext {
  const t = labelsFor(lang);
  const currency = input.currencyCode;
  const text = (field: "title" | "subtitle" | "subject" | "notes" | "terms" | "footerNote") =>
    pickText(input[field], input.translations, field, lang);
  const isQuote = input.kind === "QUOTATION";
  const common = { lang, currency, taxEnabled: input.taxEnabled, t, branchCount: input.branchCount };
  const branches = input.branchCount && input.branchCount > 0 ? input.branchCount : null;

  return {
    lang: lang.toLowerCase(),
    dir: isRtl(lang) ? "rtl" : "ltr",
    isRtl: isRtl(lang),
    locale: intlLocale(lang),
    t,
    brand: { color: business.accentColor },
    business: businessView(business),
    client: clientView(input.client),
    doc: {
      kind: input.kind,
      isQuotation: isQuote,
      isInvoice: !isQuote,
      heading: text("title") || (isQuote ? t.quotation : t.invoice),
      numberLabel: isQuote ? t.quotationNo : t.invoiceNo,
      number: input.number,
      status: input.status ?? "",
      issueDate: formatDocDate(input.issueDate, lang),
      validUntil: formatDocDate(input.validUntil, lang),
      dueDate: formatDocDate(input.dueDate, lang),
      subtitle: text("subtitle"),
      subject: text("subject"),
      notes: text("notes"),
      terms: text("terms"),
      footerNote: text("footerNote") || allPricesNote(currency, lang),
      currency,
      currencyLabel: currencyShort(currency, lang),
      quotationNumber: input.quotationNumber ?? "",
      branchCount: branches ?? "",
      branches: branches ? branchCountText(branches, lang) : "",
    },
    sections: buildSections(input.sections, common),
    hasSections: input.sections.some((s) => s.lines.length > 0),
    totals: totalsView(input.sections, { ...common, paidMinor: input.paidMinor }),
  };
}

function contractContext(
  input: ContractDocInput,
  business: BusinessProfile,
  lang: DocLang,
): DocumentContext {
  const t = labelsFor(lang);
  const currency = input.currencyCode;
  const body = pickText(input.body, input.translations, "body", lang);
  const sections = input.quotation?.sections ?? [];
  const taxEnabled = input.quotation?.taxEnabled ?? false;
  const common = { lang, currency, taxEnabled, t, branchCount: input.branchCount };
  const money = (minor: number | null | undefined) =>
    minor ? formatDocAmount(minor, currency, lang) : "";
  const billing =
    input.billingPeriod === "MONTHLY"
      ? cycleLabel("MONTHLY", 1, lang)
      : input.billingPeriod === "ONE_TIME"
        ? cycleLabel("ONE_TIME", 1, lang)
        : input.billingPeriod === "MILESTONE"
          ? lang === "AR"
            ? "حسب المراحل"
            : lang === "TR"
              ? "Aşamalara göre"
              : "By milestone"
          : "";

  return {
    lang: lang.toLowerCase(),
    dir: isRtl(lang) ? "rtl" : "ltr",
    isRtl: isRtl(lang),
    locale: intlLocale(lang),
    t,
    brand: { color: business.accentColor },
    business: businessView(business),
    client: clientView(input.client),
    doc: {
      kind: "CONTRACT",
      heading: pickText(input.title, input.translations, "title", lang) || t.contract,
      defaultHeading: t.contract,
      numberLabel: t.contractNo,
      number: input.number,
      status: input.status ?? "",
      startDate: formatDocDate(input.startDate, lang),
      endDate: formatDocDate(input.endDate, lang),
      signedAt: formatDocDate(input.signedAt, lang),
      issueDate: formatDocDate(input.signedAt ?? input.startDate ?? new Date(), lang),
      value: money(input.valueMinor),
      monthlyAmount: money(input.monthlyAmountMinor),
      billing,
      currency,
      currencyLabel: currencyShort(currency, lang),
      quotationNumber: input.quotation?.number ?? "",
      footerNote: allPricesNote(currency, lang),
    },
    sections: buildSections(sections, common),
    hasSections: sections.some((s) => s.lines.length > 0),
    totals: totalsView(sections, common),
    bodyHtml: body ? (marked.parse(body, { async: false, gfm: true, breaks: true }) as string) : "",
  };
}

export function buildDocumentContext(
  input: DocumentInput,
  business: BusinessProfile,
  lang: DocLang,
): DocumentContext {
  return input.kind === "CONTRACT"
    ? contractContext(input, business, lang)
    : salesContext(input, business, lang);
}
