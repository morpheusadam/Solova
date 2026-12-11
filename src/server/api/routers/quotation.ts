import { type Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { DEFAULT_CLAUSES } from "~/lib/documents/contract-clauses";
import { labelsFor } from "~/lib/documents/i18n";
import { type DocLang } from "~/lib/documents/types";
import { asNumber } from "~/lib/money";
import { todayUtc } from "~/lib/recurrence";
import { uuid } from "~/schemas/common";
import {
  acceptQuotationInput,
  quotationInput,
  type QuotationInput,
} from "~/schemas/documents";
import { generateContractInvoices } from "~/server/services/accounting/contract-billing";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { sectionInclude, toDocSections } from "~/server/services/documents/load";
import {
  documentTotals,
  nextContractNumber,
  nextInvoiceNumber,
  nextQuotationNumber,
  replaceInvoiceSections,
  replaceQuotationSections,
} from "~/server/services/documents/persist";

/**
 * Quotations: DRAFT → SENT → ACCEPTED / REJECTED (SENT past its validity date
 * shows as EXPIRED). Accepting turns the lines the client took into a draft
 * invoice — and, if asked, a draft contract — keeping the quotation's
 * structure, KDV and translations.
 */

const EDITABLE = new Set(["DRAFT", "SENT", "EXPIRED"]);

function header(input: QuotationInput) {
  return {
    companyId: input.companyId,
    contactId: input.contactId ?? null,
    projectId: input.projectId ?? null,
    issueDate: input.issueDate,
    validUntil: input.validUntil ?? null,
    currencyCode: input.currencyCode,
    language: input.language,
    taxEnabled: input.taxEnabled,
    templateId: input.templateId ?? null,
    title: input.title ?? null,
    subtitle: input.subtitle ?? null,
    subject: input.subject ?? null,
    notes: input.notes ?? null,
    terms: input.terms ?? null,
    footerNote: input.footerNote ?? null,
    internalNotes: input.internalNotes ?? null,
    translations: (input.translations ?? {}) as Prisma.InputJsonValue,
    branchCount: input.branchCount ?? null,
    ...documentTotals(input.sections, input.taxEnabled, input.branchCount ?? null),
  };
}

export const quotationRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          companyId: uuid.optional(),
          status: z.enum(["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"]).optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const settings = await ctx.db.settings.findUnique({ where: { id: 1 } });
      // Offers past their validity date expire on their own.
      await ctx.db.quotation.updateMany({
        where: { status: "SENT", validUntil: { lt: todayUtc(settings?.timezone ?? "UTC") } },
        data: { status: "EXPIRED" },
      });
      const rows = await ctx.db.quotation.findMany({
        where: { companyId: input?.companyId, status: input?.status },
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        include: {
          company: { select: { id: true, name: true } },
          invoices: { select: { id: true, invoiceNumber: true } },
          contracts: { select: { id: true, number: true } },
        },
      });
      return rows.map((q) => ({
        id: q.id,
        number: q.number,
        status: q.status,
        subject: q.subject,
        subtitle: q.subtitle,
        issueDate: q.issueDate,
        validUntil: q.validUntil,
        currencyCode: q.currencyCode,
        language: q.language,
        company: q.company,
        invoices: q.invoices,
        contracts: q.contracts,
        subtotalMinor: asNumber(q.subtotalMinor),
        taxMinor: asNumber(q.taxMinor),
        totalMinor: asNumber(q.totalMinor),
      }));
    }),

  byId: protectedProcedure.input(uuid).query(async ({ ctx, input }) => {
    const q = await ctx.db.quotation.findUnique({
      where: { id: input },
      include: {
        company: { select: { id: true, name: true, currencyCode: true } },
        sections: sectionInclude,
        invoices: { select: { id: true, invoiceNumber: true, status: true } },
        contracts: { select: { id: true, number: true, title: true } },
      },
    });
    if (!q) throw new TRPCError({ code: "NOT_FOUND" });
    return {
      id: q.id,
      number: q.number,
      status: q.status,
      companyId: q.companyId,
      company: q.company,
      contactId: q.contactId,
      projectId: q.projectId,
      issueDate: q.issueDate,
      validUntil: q.validUntil,
      currencyCode: q.currencyCode,
      language: q.language,
      taxEnabled: q.taxEnabled,
      branchCount: q.branchCount,
      templateId: q.templateId,
      title: q.title,
      subtitle: q.subtitle,
      subject: q.subject,
      notes: q.notes,
      terms: q.terms,
      footerNote: q.footerNote,
      internalNotes: q.internalNotes,
      translations: q.translations,
      sentAt: q.sentAt,
      decidedAt: q.decidedAt,
      decisionNote: q.decisionNote,
      subtotalMinor: asNumber(q.subtotalMinor),
      taxMinor: asNumber(q.taxMinor),
      totalMinor: asNumber(q.totalMinor),
      sections: toDocSections(q.sections),
      invoices: q.invoices,
      contracts: q.contracts,
    };
  }),

  create: protectedProcedure.input(quotationInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const number = await nextQuotationNumber(tx, settings.quotationNumberFormat, input.issueDate);
      const q = await tx.quotation.create({ data: { ...header(input), number, status: "DRAFT" } });
      await replaceQuotationSections(tx, q.id, input.sections, input.taxEnabled, input.branchCount ?? null);
      return { id: q.id, number: q.number };
    }),
  ),

  update: protectedProcedure
    .input(z.object({ id: uuid, data: quotationInput }))
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const q = await tx.quotation.findUnique({ where: { id: input.id } });
        if (!q) throw new TRPCError({ code: "NOT_FOUND" });
        if (!EDITABLE.has(q.status)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "This quotation was decided. Reopen it to edit, or duplicate it.",
          });
        }
        await tx.quotation.update({
          where: { id: q.id },
          // Editing an expired offer (e.g. new validity date) makes it live again.
          data: { ...header(input.data), ...(q.status === "EXPIRED" ? { status: "SENT" } : {}) },
        });
        await replaceQuotationSections(tx, q.id, input.data.sections, input.data.taxEnabled, input.data.branchCount ?? null);
        return { id: q.id, number: q.number };
      }),
    ),

  duplicate: protectedProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const source = await tx.quotation.findUnique({
        where: { id: input },
        include: { sections: sectionInclude },
      });
      if (!source) throw new TRPCError({ code: "NOT_FOUND" });
      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const today = todayUtc(settings.timezone);
      const number = await nextQuotationNumber(tx, settings.quotationNumberFormat, today);
      const sections = toDocSections(source.sections) as QuotationInput["sections"];
      const q = await tx.quotation.create({
        data: {
          number,
          status: "DRAFT",
          companyId: source.companyId,
          contactId: source.contactId,
          projectId: source.projectId,
          issueDate: today,
          validUntil: new Date(today.getTime() + settings.quotationValidityDays * 86_400_000),
          currencyCode: source.currencyCode,
          language: source.language,
          taxEnabled: source.taxEnabled,
          templateId: source.templateId,
          branchCount: source.branchCount,
          title: source.title,
          subtitle: source.subtitle,
          subject: source.subject,
          notes: source.notes,
          terms: source.terms,
          footerNote: source.footerNote,
          internalNotes: source.internalNotes,
          translations: source.translations ?? {},
          ...documentTotals(sections, source.taxEnabled, source.branchCount),
        },
      });
      await replaceQuotationSections(tx, q.id, sections, source.taxEnabled, source.branchCount);
      return { id: q.id, number: q.number };
    }),
  ),

  markSent: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const q = await ctx.db.quotation.findUnique({ where: { id: input } });
    if (!q) throw new TRPCError({ code: "NOT_FOUND" });
    if (q.status !== "DRAFT" && q.status !== "EXPIRED") {
      throw new TRPCError({ code: "CONFLICT", message: "Only drafts can be marked as sent." });
    }
    const updated = await ctx.db.quotation.update({
      where: { id: input },
      data: { status: "SENT", sentAt: new Date() },
    });
    return { id: updated.id, number: updated.number };
  }),

  reject: protectedProcedure
    .input(z.object({ id: uuid, note: z.string().max(2000).optional().nullable() }))
    .mutation(async ({ ctx, input }) => {
      const q = await ctx.db.quotation.findUnique({ where: { id: input.id } });
      if (!q) throw new TRPCError({ code: "NOT_FOUND" });
      if (q.status === "ACCEPTED") {
        throw new TRPCError({ code: "CONFLICT", message: "This quotation was already accepted." });
      }
      const updated = await ctx.db.quotation.update({
        where: { id: input.id },
        data: { status: "REJECTED", decidedAt: new Date(), decisionNote: input.note ?? null },
      });
      return { id: updated.id, number: updated.number };
    }),

  /** Back to DRAFT — not once it has produced an invoice. */
  reopen: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const q = await ctx.db.quotation.findUnique({
      where: { id: input },
      include: { _count: { select: { invoices: true } } },
    });
    if (!q) throw new TRPCError({ code: "NOT_FOUND" });
    if (q._count.invoices > 0) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "An invoice was created from this quotation. Duplicate it instead.",
      });
    }
    const updated = await ctx.db.quotation.update({
      where: { id: input },
      data: { status: "DRAFT", decidedAt: null, decisionNote: null },
    });
    return { id: updated.id, number: updated.number };
  }),

  /**
   * ACCEPTED: the chosen lines become a draft invoice (every section billed,
   * so recurring and optional lines the client took are charged too), and
   * optionally a draft contract linked to this quotation.
   */
  accept: protectedProcedure.input(acceptQuotationInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const q = await tx.quotation.findUnique({
        where: { id: input.id },
        include: { sections: sectionInclude, company: true },
      });
      if (!q) throw new TRPCError({ code: "NOT_FOUND" });
      if (q.status === "ACCEPTED" || q.status === "REJECTED") {
        throw new TRPCError({ code: "CONFLICT", message: "This quotation was already decided." });
      }

      const chosen = new Set(input.lineKeys);
      const sections = toDocSections(q.sections);
      for (const [i, s] of sections.entries()) {
        if (s.kind !== "OPTIONAL" || s.optionRule !== "ONE") continue;
        const picked = s.lines.filter((_, j) => chosen.has(`${i}.${j}`)).length;
        if (picked > 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `Only one option can be chosen in "${s.title ?? "Optional services"}".`,
          });
        }
      }

      const branchCount = input.branchCount ?? q.branchCount ?? null;
      const picked = sections
        .map((s, i) => ({
          ...s,
          kind: "STANDARD" as const,
          lines: s.lines.filter((_, j) => chosen.has(`${i}.${j}`)),
        }))
        .filter((s) => s.lines.length > 0) as QuotationInput["sections"];
      if (!picked.length) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Pick at least one line." });
      }

      // With a contract, recurring lines go on its billing schedule (billed
      // every period with the branch count of the day); the first invoice
      // keeps the one-time lines.
      const isRecurring = (cycle: string) => !["ONE_TIME", "ON_DEMAND", "DAILY"].includes(cycle);
      const schedule = input.createContract && input.scheduleRecurring;
      const recurringLines = schedule ? picked.flatMap((s) => s.lines.filter((l) => isRecurring(l.cycle))) : [];
      const billed = (
        schedule
          ? picked.map((s) => ({ ...s, lines: s.lines.filter((l) => !isRecurring(l.cycle)) }))
          : picked
      ).filter((s) => s.lines.length > 0);

      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      let invoice: { id: string; invoiceNumber: string } | null = null;
      let contract: { id: string; number: string | null } | null = null;

      if (input.createContract) {
        const lang = q.language as DocLang;
        const number = await nextContractNumber(tx, settings.contractNumberFormat, input.issueDate);
        const totals = documentTotals(picked, q.taxEnabled, branchCount);
        contract = await tx.contract.create({
          data: {
            companyId: q.companyId,
            title: q.subject || labelsFor(lang).contract,
            number,
            language: q.language,
            quotationId: q.id,
            startDate: input.issueDate,
            valueMinor: totals.totalMinor,
            billingPeriod: recurringLines.length ? "MONTHLY" : "ONE_TIME",
            // Recurring billing starts right away; a contract without a
            // schedule waits to be signed and activated.
            status: recurringLines.length && input.activateContract ? "ACTIVE" : "DRAFT",
            body: DEFAULT_CLAUSES[lang],
            billingItems: {
              create: recurringLines.map((l, position) => ({
                position,
                description: l.description,
                details: l.details ?? null,
                unit: l.unit ?? null,
                quantity: l.quantity,
                unitPriceMinor: l.unitPriceMinor,
                discountPct: l.discountPct,
                perBranch: l.perBranch ?? false,
                cycle: l.cycle,
                intervalCount: l.intervalCount,
                startDate: l.startDate ?? input.issueDate,
                endDate: l.endDate ?? null,
                taxEnabled: q.taxEnabled && l.taxEnabled,
                taxRatePct: l.taxRatePct,
                translations: (l.translations ?? {}) as Prisma.InputJsonValue,
              })),
            },
            ...(branchCount
              ? { branchCounts: { create: { effectiveFrom: input.issueDate, count: branchCount, note: `Accepted ${q.number}` } } }
              : {}),
          },
          select: { id: true, number: true },
        });
      }

      if (input.createInvoice && billed.length) {
        const invoiceNumber = await nextInvoiceNumber(tx, settings.invoiceNumberFormat, input.issueDate);
        const created = await tx.invoice.create({
          data: {
            companyId: q.companyId,
            contactId: q.contactId,
            projectId: q.projectId,
            quotationId: q.id,
            contractId: contract?.id ?? null,
            invoiceNumber,
            issueDate: input.issueDate,
            dueDate:
              input.dueDate ??
              new Date(input.issueDate.getTime() + settings.invoiceDueDays * 86_400_000),
            status: "DRAFT",
            subject: q.subject,
            language: q.language,
            taxEnabled: q.taxEnabled,
            branchCount,
            currencyCode: q.currencyCode,
            terms: q.terms,
            footerNote: q.footerNote,
            translations: (() => {
              // Invoice keeps translated subject/terms/footer, not the offer's title.
              const t = (q.translations ?? {}) as Record<string, Record<string, string>>;
              const out: Record<string, Record<string, string>> = {};
              for (const [lang, fields] of Object.entries(t)) {
                const { subject, terms, footerNote } = fields ?? {};
                out[lang] = Object.fromEntries(
                  Object.entries({ subject, terms, footerNote }).filter(([, v]) => v),
                ) as Record<string, string>;
              }
              return out as Prisma.InputJsonValue;
            })(),
            ...documentTotals(billed, q.taxEnabled, branchCount),
          },
        });
        await replaceInvoiceSections(tx, created.id, billed, q.taxEnabled, branchCount);
        invoice = { id: created.id, invoiceNumber: created.invoiceNumber };
      }

      await tx.quotation.update({
        where: { id: q.id },
        data: {
          status: "ACCEPTED",
          decidedAt: new Date(),
          decisionNote: input.note ?? null,
          branchCount,
        },
      });
      return { id: q.id, number: q.number, invoice, contract, scheduled: recurringLines.length };
    }).then(async (result) => {
      // Bill the periods already due on the new contract's schedule.
      if (result.contract && result.scheduled && input.activateContract) {
        await generateContractInvoices(ctx.db, { contractId: result.contract.id });
      }
      return result;
    }),
  ),

  delete: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const q = await ctx.db.quotation.findUnique({
      where: { id: input },
      include: { _count: { select: { invoices: true } } },
    });
    if (!q) throw new TRPCError({ code: "NOT_FOUND" });
    if (q._count.invoices > 0) {
      throw new TRPCError({ code: "CONFLICT", message: "This quotation has invoices; it can't be deleted." });
    }
    await ctx.db.quotation.delete({ where: { id: input } });
    return { id: q.id, number: q.number };
  }),
});
