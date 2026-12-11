import { readFile } from "node:fs/promises";
import path from "node:path";

import { type Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";

import { env } from "~/env";
import { builtinFor } from "~/lib/documents/builtin-templates";
import {
  type BusinessProfile,
  type ClientProfile,
  type ContractDocInput,
  type DocLang,
  type DocSection,
  type DocumentKind,
  type SalesDocInput,
  type Translations,
} from "~/lib/documents/types";
import { asNumber } from "~/lib/money";
import { todayUtc } from "~/lib/recurrence";
import { type Tx } from "~/server/db";
import { currentBranchCount } from "~/server/services/accounting/contract-billing";

/**
 * Reads quotations, invoices and contracts from the database into the plain
 * shapes the view-model understands, plus the workspace business profile and
 * the template a document prints with.
 */

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

/** "/api/uploads/x.png" → data: URI, so headless printing needs no session. */
export async function inlineUpload(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  if (!url.startsWith("/api/uploads/")) return url;
  const name = path.basename(url);
  const mime = MIME[path.extname(name).toLowerCase()];
  if (!mime) return null;
  try {
    const bytes = await readFile(path.join(env.UPLOADS_DIR, name));
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function loadBusiness(
  db: Tx,
  opts: { inlineLogo?: boolean } = {},
): Promise<BusinessProfile> {
  const s = await db.settings.findUnique({ where: { id: 1 } });
  const logo = s?.docLogoUrl ?? null;
  return {
    name: s?.freelancerName || "MexCode",
    legalName: s?.bizLegalName ?? null,
    logoUrl: opts.inlineLogo ? await inlineUpload(logo) : logo,
    address: s?.bizAddress ?? null,
    phone: s?.bizPhone ?? null,
    email: s?.freelancerEmail || null,
    website: s?.bizWebsite ?? null,
    taxId: s?.bizTaxId ?? null,
    taxOffice: s?.bizTaxOffice ?? null,
    bankDetails: s?.bizBankDetails ?? null,
    accentColor: s?.docAccentColor ?? "#1E5EFF",
  };
}

type Company = Prisma.CompanyGetPayload<object>;
type Contact = Prisma.ContactGetPayload<object>;

export function clientProfile(company: Company, contact?: Contact | null): ClientProfile {
  return {
    name: company.name,
    legalName: company.legalName,
    address: company.address,
    city: company.city,
    country: company.country,
    phone: company.phone,
    email: company.email,
    taxId: company.taxId,
    taxOffice: company.taxOffice,
    contactName: contact?.name ?? null,
    contactRole: contact?.role ?? null,
  };
}

type DbLine = {
  id: string;
  description: string;
  details: string | null;
  unit: string | null;
  quantity: Prisma.Decimal;
  unitPriceMinor: bigint;
  discountPct: Prisma.Decimal;
  cycle: DocSection["lines"][number]["cycle"];
  intervalCount: number;
  startDate: Date | null;
  endDate: Date | null;
  periodText: string | null;
  isIncluded: boolean;
  taxEnabled: boolean;
  taxRatePct: Prisma.Decimal;
  perBranch: boolean;
  translations: Prisma.JsonValue;
  productId?: string | null;
  sourceId?: string | null;
  sourceType?: string | null;
};

type DbSection = {
  id: string;
  kind: DocSection["kind"];
  title: string | null;
  description: string | null;
  optionRule: DocSection["optionRule"];
  translations: Prisma.JsonValue;
  lines: DbLine[];
};

function json<T>(value: Prisma.JsonValue): T | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as T) : null;
}

/** DB rows → DocSection (numbers instead of Decimal/BigInt, ISO dates). */
export function toDocSections(sections: DbSection[]): DocSection[] {
  return sections.map((s) => ({
    id: s.id,
    kind: s.kind,
    title: s.title,
    description: s.description,
    optionRule: s.optionRule,
    translations: json<Translations<"title" | "description">>(s.translations),
    lines: s.lines.map((l) => ({
      id: l.id,
      productId: l.productId ?? (l.sourceType === "PRODUCT" ? (l.sourceId ?? null) : null),
      description: l.description,
      details: l.details,
      unit: l.unit,
      quantity: Number(l.quantity),
      unitPriceMinor: asNumber(l.unitPriceMinor),
      discountPct: Number(l.discountPct),
      cycle: l.cycle,
      intervalCount: l.intervalCount,
      startDate: l.startDate ? l.startDate.toISOString().slice(0, 10) : null,
      endDate: l.endDate ? l.endDate.toISOString().slice(0, 10) : null,
      periodText: l.periodText,
      isIncluded: l.isIncluded,
      taxEnabled: l.taxEnabled,
      taxRatePct: Number(l.taxRatePct),
      perBranch: l.perBranch,
      translations: json<Translations<"description" | "details" | "unit" | "periodText">>(
        l.translations,
      ),
    })),
  }));
}

export const sectionInclude = {
  orderBy: { position: "asc" },
  include: { lines: { orderBy: { position: "asc" } } },
} as const;

const docTranslations = (value: Prisma.JsonValue) =>
  json<Translations<"title" | "subtitle" | "subject" | "notes" | "terms" | "footerNote">>(value);

export async function loadQuotationDoc(db: Tx, id: string) {
  const q = await db.quotation.findUnique({
    where: { id },
    include: { company: true, contact: true, sections: sectionInclude },
  });
  if (!q) throw new TRPCError({ code: "NOT_FOUND", message: "Quotation not found." });
  const input: SalesDocInput = {
    kind: "QUOTATION",
    number: q.number,
    status: q.status,
    issueDate: q.issueDate,
    validUntil: q.validUntil,
    currencyCode: q.currencyCode,
    taxEnabled: q.taxEnabled,
    branchCount: q.branchCount,
    title: q.title,
    subtitle: q.subtitle,
    subject: q.subject,
    notes: q.notes,
    terms: q.terms,
    footerNote: q.footerNote,
    translations: docTranslations(q.translations),
    sections: toDocSections(q.sections),
    client: clientProfile(q.company, q.contact),
  };
  return { input, language: q.language as DocLang, templateId: q.templateId, record: q };
}

export async function loadInvoiceDoc(db: Tx, id: string) {
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      company: true,
      contact: true,
      quotation: { select: { number: true } },
      sections: sectionInclude,
      payments: { select: { amountMinor: true } },
    },
  });
  if (!inv) throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
  const input: SalesDocInput = {
    kind: "INVOICE",
    number: inv.invoiceNumber,
    status: inv.status,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    currencyCode: inv.currencyCode,
    taxEnabled: inv.taxEnabled,
    branchCount: inv.branchCount,
    title: inv.title,
    subtitle: inv.subtitle,
    subject: inv.subject,
    notes: inv.notes,
    terms: inv.terms,
    footerNote: inv.footerNote,
    translations: docTranslations(inv.translations),
    sections: toDocSections(inv.sections),
    client: clientProfile(inv.company, inv.contact),
    paidMinor: inv.payments.reduce((s, p) => s + asNumber(p.amountMinor), 0),
    quotationNumber: inv.quotation?.number ?? null,
  };
  return { input, language: inv.language as DocLang, templateId: inv.templateId, record: inv };
}

export async function loadContractDoc(db: Tx, id: string) {
  const c = await db.contract.findUnique({
    where: { id },
    include: {
      company: true,
      quotation: { include: { sections: sectionInclude } },
      billingItems: { where: { isActive: true }, orderBy: { position: "asc" } },
      branchCounts: true,
    },
  });
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Contract not found." });
  const settings = await db.settings.findUnique({ where: { id: 1 } });
  const branchCount = currentBranchCount(c.branchCounts, todayUtc(settings?.timezone ?? "UTC"));
  // The contract's own billing schedule replaces the offer's recurring
  // section (it holds today's prices).
  const scheduled: DocSection | null = c.billingItems.length
    ? {
        kind: "RECURRING",
        optionRule: "ANY",
        lines: c.billingItems.map((i) => ({
          description: i.description,
          details: i.details,
          unit: i.unit,
          quantity: Number(i.quantity),
          unitPriceMinor: asNumber(i.unitPriceMinor),
          discountPct: Number(i.discountPct),
          cycle: i.cycle,
          intervalCount: i.intervalCount,
          startDate: i.startDate.toISOString().slice(0, 10),
          endDate: i.endDate ? i.endDate.toISOString().slice(0, 10) : null,
          isIncluded: false,
          taxEnabled: i.taxEnabled,
          taxRatePct: Number(i.taxRatePct),
          perBranch: i.perBranch,
          translations: json<Translations<"description" | "details" | "unit" | "periodText">>(i.translations),
        })),
      }
    : null;
  const offerSections = c.quotation
    ? toDocSections(c.quotation.sections).filter(
        (s) => s.kind !== "OPTIONAL" && !(scheduled && s.kind === "RECURRING"),
      )
    : [];
  const input: ContractDocInput = {
    kind: "CONTRACT",
    number: c.number ?? "—",
    title: c.title,
    status: c.status,
    startDate: c.startDate,
    endDate: c.endDate,
    signedAt: c.signedAt,
    valueMinor: c.valueMinor === null ? null : asNumber(c.valueMinor),
    monthlyAmountMinor: c.monthlyAmountMinor === null ? null : asNumber(c.monthlyAmountMinor),
    billingPeriod: c.billingPeriod,
    currencyCode:
      c.quotation?.currencyCode ?? c.company.currencyCode ?? settings?.baseCurrency ?? "USD",
    body: c.body,
    translations: json<Translations<"title" | "body">>(c.translations),
    client: clientProfile(c.company),
    branchCount,
    // Optional extras stay out of a contract unless they were accepted
    // (accepted lines become standard ones on the invoice, not here).
    quotation:
      c.quotation || scheduled
        ? {
            number: c.quotation?.number ?? "",
            taxEnabled: c.quotation?.taxEnabled ?? c.billingItems.some((i) => i.taxEnabled),
            sections: [...offerSections, ...(scheduled ? [scheduled] : [])],
          }
        : null,
  };
  return { input, language: c.language as DocLang, templateId: c.templateId, record: c };
}

export async function loadDocument(db: Tx, kind: DocumentKind, id: string) {
  if (kind === "QUOTATION") return loadQuotationDoc(db, id);
  if (kind === "INVOICE") return loadInvoiceDoc(db, id);
  return loadContractDoc(db, id);
}

/** The document's own template, else the default for its kind, else built-in. */
export async function resolveTemplate(
  db: Tx,
  kind: DocumentKind,
  templateId?: string | null,
): Promise<{ id: string | null; name: string; html: string; css: string }> {
  if (templateId) {
    const t = await db.documentTemplate.findUnique({ where: { id: templateId } });
    if (t && t.kind === kind) return t;
  }
  const fallback = await db.documentTemplate.findFirst({
    where: { kind },
    orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
  });
  if (fallback) return fallback;
  const builtin = builtinFor(kind);
  return { id: null, name: builtin.name, html: builtin.html, css: builtin.css };
}

/** First boot: one editable copy of each built-in layout, marked default. */
export async function ensureDefaultTemplates(db: Tx) {
  for (const kind of ["QUOTATION", "INVOICE", "CONTRACT"] as const) {
    if (await db.documentTemplate.findFirst({ where: { kind } })) continue;
    const b = builtinFor(kind);
    await db.documentTemplate.create({
      data: { name: b.name, kind, html: b.html, css: b.css, isDefault: true, builtinKey: b.key },
    });
  }
}
