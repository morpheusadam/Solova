import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { Prisma } from "@prisma/client";

import { asNumber } from "~/lib/money";
import { todayUtc } from "~/lib/recurrence";
import {
  accountInput,
  expenseInput,
  journalEntryInput,
  paymentInput,
  recurringExpenseInput,
  recurringExpenseUpdateInput,
  recurringRateInput,
} from "~/schemas/accounting";
import { uuid } from "~/schemas/common";
import { invoiceDocInput, type InvoiceDocInput } from "~/schemas/documents";
import { splitBase } from "~/lib/split";
import { generateContractInvoicesThrottled } from "~/server/services/accounting/contract-billing";
import { applyPaymentSplit, resolveSplit } from "~/server/services/accounting/splits";
import { adminProcedure, createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import {
  postExpense,
  postInvoiceIssued,
  postJournalEntry,
  postPaymentReceived,
  refreshInvoiceStatus,
  reverseExpenseEntry,
  reverseJournalEntry,
} from "~/server/services/accounting/posting";
import {
  applyRatesToGenerated,
  expenseTax,
  generateDueRecurringExpenses,
  generateDueRecurringExpensesThrottled,
  planNextDate,
  rateOn,
} from "~/server/services/accounting/recurring";
import { sectionInclude, toDocSections } from "~/server/services/documents/load";
import {
  documentTotals,
  nextInvoiceNumber,
  replaceInvoiceSections,
} from "~/server/services/documents/persist";
import {
  balanceSheet,
  incomeReport,
  profitAndLoss,
} from "~/server/services/accounting/reports";

export const accountingRouter = createTRPCRouter({
  // ── chart of accounts (the ledger is admin-only: it shows partners' balances) ──
  /**
   * Every account with its balance (all posted entries), shown the way it
   * normally sits: assets & expenses as debit − credit, the rest credit − debit.
   */
  accounts: adminProcedure.query(async ({ ctx }) => {
    const [accounts, sums] = await Promise.all([
      ctx.db.account.findMany({ orderBy: { code: "asc" } }),
      ctx.db.$queryRaw<{ accountId: string; debit: bigint; credit: bigint }[]>(Prisma.sql`
        SELECT l."account_id" AS "accountId",
               SUM(l."debit_minor")::bigint AS debit,
               SUM(l."credit_minor")::bigint AS credit
          FROM "journal_lines" l
          JOIN "journal_entries" e ON e."id" = l."entry_id"
         WHERE e."is_posted"
         GROUP BY l."account_id"`),
    ]);
    const byId = new Map(sums.map((r) => [r.accountId, r]));
    return accounts.map((a) => {
      const r = byId.get(a.id);
      const debit = r ? Number(r.debit) : 0;
      const credit = r ? Number(r.credit) : 0;
      return { ...a, balanceMinor: a.normalBalance === "DEBIT" ? debit - credit : credit - debit };
    });
  }),

  /** One account's statement: its journal lines with a running balance. */
  accountLedger: adminProcedure
    .input(z.object({ accountId: uuid, take: z.number().int().min(1).max(1000).default(300) }))
    .query(async ({ ctx, input }) => {
      const account = await ctx.db.account.findUniqueOrThrow({ where: { id: input.accountId } });
      const lines = await ctx.db.journalLine.findMany({
        where: { accountId: input.accountId, entry: { isPosted: true } },
        orderBy: [{ entry: { entryDate: "asc" } }, { entry: { createdAt: "asc" } }],
        include: {
          entry: {
            select: {
              id: true,
              entryDate: true,
              memo: true,
              referenceType: true,
              company: { select: { name: true } },
            },
          },
        },
      });
      const sign = account.normalBalance === "DEBIT" ? 1 : -1;
      let running = 0;
      const rows = lines.map((l) => {
        const debit = asNumber(l.debitMinor);
        const credit = asNumber(l.creditMinor);
        running += sign * (debit - credit);
        return {
          id: l.id,
          date: l.entry.entryDate,
          memo: l.entry.memo,
          referenceType: l.entry.referenceType,
          company: l.entry.company?.name ?? null,
          debitMinor: debit,
          creditMinor: credit,
          balanceMinor: running,
        };
      });
      return {
        account: { id: account.id, code: account.code, name: account.name, type: account.type, normalBalance: account.normalBalance },
        balanceMinor: running,
        // Newest first, limited.
        rows: rows.reverse().slice(0, input.take),
      };
    }),

  /** Accounts to pick from (expense / revenue categories) — no partner accounts. */
  accountOptions: protectedProcedure.query(({ ctx }) =>
    ctx.db.account.findMany({
      where: { isActive: true, splitParty: null },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, type: true, parentId: true },
    }),
  ),

  createAccount: adminProcedure.input(accountInput).mutation(({ ctx, input }) => {
    const normalBalance =
      input.type === "ASSET" || input.type === "EXPENSE" ? "DEBIT" : "CREDIT";
    return ctx.db.account.create({ data: { ...input, normalBalance } });
  }),

  updateAccount: adminProcedure
    .input(z.object({ id: uuid, name: z.string().min(1).max(200), isActive: z.boolean() }))
    .mutation(({ ctx, input }) =>
      ctx.db.account.update({
        where: { id: input.id },
        data: { name: input.name, isActive: input.isActive },
      }),
    ),

  // ── journal ───────────────────────────────────────────────────────────────
  journal: adminProcedure
    .input(z.object({ page: z.number().int().min(1).default(1) }).optional())
    .query(async ({ ctx, input }) => {
      const page = input?.page ?? 1;
      const pageSize = 25;
      const [total, entries] = await Promise.all([
        ctx.db.journalEntry.count(),
        ctx.db.journalEntry.findMany({
          orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            lines: { include: { account: { select: { code: true, name: true } } } },
            company: { select: { id: true, name: true } },
          },
        }),
      ]);
      return {
        total,
        page,
        pageSize,
        entries: entries.map((e) => ({
          ...e,
          lines: e.lines.map((l) => ({
            ...l,
            debitMinor: asNumber(l.debitMinor),
            creditMinor: asNumber(l.creditMinor),
          })),
        })),
      };
    }),

  createJournalEntry: adminProcedure
    .input(journalEntryInput)
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction((tx) =>
        postJournalEntry(tx, { ...input, referenceType: "MANUAL" }),
      ),
    ),

  reverseEntry: adminProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction((tx) => reverseJournalEntry(tx, input)),
  ),

  // ── invoices ──────────────────────────────────────────────────────────
  invoices: protectedProcedure
    .input(z.object({ companyId: uuid.optional() }).optional())
    .query(async ({ ctx, input }) => {
      await generateContractInvoicesThrottled(ctx.db);
      const invoices = await ctx.db.invoice.findMany({
        where: { companyId: input?.companyId },
        orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
        include: {
          company: { select: { id: true, name: true } },
          quotation: { select: { id: true, number: true } },
          payments: { select: { amountMinor: true } },
        },
      });
      return invoices.map((i) => ({
        id: i.id,
        invoiceNumber: i.invoiceNumber,
        issueDate: i.issueDate,
        dueDate: i.dueDate,
        status: i.status,
        subject: i.subject,
        language: i.language,
        currencyCode: i.currencyCode,
        company: i.company,
        quotation: i.quotation,
        subtotalMinor: asNumber(i.subtotalMinor),
        taxMinor: asNumber(i.taxMinor),
        totalMinor: asNumber(i.totalMinor),
        paidMinor: i.payments.reduce((s, p) => s + asNumber(p.amountMinor), 0),
      }));
    }),

  invoiceById: protectedProcedure.input(uuid).query(async ({ ctx, input }) => {
    const invoice = await ctx.db.invoice.findUnique({
      where: { id: input },
      include: {
        company: { select: { id: true, name: true, currencyCode: true } },
        contract: { select: { id: true, title: true } },
        project: { select: { id: true, name: true } },
        quotation: { select: { id: true, number: true } },
        sections: sectionInclude,
        payments: { orderBy: { paidAt: "desc" } },
      },
    });
    if (!invoice) throw new TRPCError({ code: "NOT_FOUND" });
    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      companyId: invoice.companyId,
      company: invoice.company,
      contactId: invoice.contactId,
      contractId: invoice.contractId,
      contract: invoice.contract,
      projectId: invoice.projectId,
      project: invoice.project,
      quotation: invoice.quotation,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      currencyCode: invoice.currencyCode,
      language: invoice.language,
      taxEnabled: invoice.taxEnabled,
      branchCount: invoice.branchCount,
      splitTemplateId: invoice.splitTemplateId,
      templateId: invoice.templateId,
      title: invoice.title,
      subtitle: invoice.subtitle,
      subject: invoice.subject,
      notes: invoice.notes,
      terms: invoice.terms,
      footerNote: invoice.footerNote,
      internalNotes: invoice.internalNotes,
      translations: invoice.translations,
      subtotalMinor: asNumber(invoice.subtotalMinor),
      taxMinor: asNumber(invoice.taxMinor),
      totalMinor: asNumber(invoice.totalMinor),
      sections: toDocSections(invoice.sections),
      payments: invoice.payments.map((p) => ({ ...p, amountMinor: asNumber(p.amountMinor) })),
      paidMinor: invoice.payments.reduce((s, p) => s + asNumber(p.amountMinor), 0),
    };
  }),

  /** Creates a DRAFT invoice numbered from Settings → invoice number format. */
  createInvoice: protectedProcedure.input(invoiceDocInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const invoiceNumber = await nextInvoiceNumber(tx, settings.invoiceNumberFormat, input.issueDate);
      const invoice = await tx.invoice.create({
        data: {
          ...invoiceHeader(input),
          invoiceNumber,
          status: "DRAFT",
        },
      });
      await replaceInvoiceSections(tx, invoice.id, input.sections, input.taxEnabled, input.branchCount ?? null);
      return { id: invoice.id, invoiceNumber: invoice.invoiceNumber };
    }),
  ),

  /** Drafts only — an issued invoice is in the ledger; void and re-issue instead. */
  updateInvoice: protectedProcedure
    .input(z.object({ id: uuid, data: invoiceDocInput }))
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const invoice = await tx.invoice.findUnique({ where: { id: input.id } });
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND" });
        if (invoice.status !== "DRAFT") {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Only draft invoices can be edited. Void it and duplicate to change an issued invoice.",
          });
        }
        await tx.invoice.update({ where: { id: input.id }, data: invoiceHeader(input.data) });
        await replaceInvoiceSections(tx, input.id, input.data.sections, input.data.taxEnabled, input.data.branchCount ?? null);
        return { id: invoice.id, invoiceNumber: invoice.invoiceNumber };
      }),
    ),

  /** Copies an invoice into a new draft dated today (e.g. next month's bill). */
  duplicateInvoice: protectedProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const source = await tx.invoice.findUnique({
        where: { id: input },
        include: { sections: sectionInclude },
      });
      if (!source) throw new TRPCError({ code: "NOT_FOUND" });
      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const today = todayUtc(settings.timezone);
      const invoiceNumber = await nextInvoiceNumber(tx, settings.invoiceNumberFormat, today);
      const sections = toDocSections(source.sections) as InvoiceDocInput["sections"];
      const invoice = await tx.invoice.create({
        data: {
          companyId: source.companyId,
          contactId: source.contactId,
          contractId: source.contractId,
          projectId: source.projectId,
          quotationId: source.quotationId,
          invoiceNumber,
          issueDate: today,
          dueDate: new Date(today.getTime() + settings.invoiceDueDays * 86_400_000),
          status: "DRAFT",
          title: source.title,
          subtitle: source.subtitle,
          subject: source.subject,
          language: source.language,
          taxEnabled: source.taxEnabled,
          currencyCode: source.currencyCode,
          notes: source.notes,
          terms: source.terms,
          footerNote: source.footerNote,
          internalNotes: source.internalNotes,
          translations: source.translations ?? {},
          templateId: source.templateId,
          branchCount: source.branchCount,
          splitTemplateId: source.splitTemplateId,
          ...documentTotals(sections, source.taxEnabled, source.branchCount),
        },
      });
      await replaceInvoiceSections(tx, invoice.id, sections, source.taxEnabled, source.branchCount);
      return { id: invoice.id, invoiceNumber };
    }),
  ),

  /** DRAFT → SENT: DR AR / CR Revenue + CR Taxes Payable for the KDV. */
  postInvoice: protectedProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: input } });
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND" });
      if (invoice.status !== "DRAFT") {
        throw new TRPCError({ code: "CONFLICT", message: "Only draft invoices can be issued." });
      }
      if (asNumber(invoice.totalMinor) <= 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The invoice total is zero — add priced lines first." });
      }
      if (!invoice.branchCount) {
        const perBranch = await tx.invoiceLine.count({ where: { invoiceId: invoice.id, perBranch: true } });
        if (perBranch) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This invoice has per-branch lines — set the number of branches before issuing it.",
          });
        }
      }
      await postInvoiceIssued(tx, {
        id: invoice.id,
        companyId: invoice.companyId,
        totalMinor: asNumber(invoice.totalMinor),
        taxMinor: asNumber(invoice.taxMinor),
        issueDate: invoice.issueDate,
        invoiceNumber: invoice.invoiceNumber,
      });
      const updated = await tx.invoice.update({ where: { id: input }, data: { status: "SENT" } });
      await refreshInvoiceStatus(tx, input);
      return { id: updated.id, invoiceNumber: updated.invoiceNumber };
    }),
  ),

  /** VOID an issued invoice by reversing its journal entry — history stays intact. */
  voidInvoice: protectedProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({
        where: { id: input },
        include: { payments: true },
      });
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND" });
      if (invoice.payments.length > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Invoice has payments — reverse those first.",
        });
      }
      const entry = await tx.journalEntry.findFirst({
        where: { referenceType: "INVOICE", referenceId: invoice.id, reversedByEntryId: null },
      });
      if (entry) {
        await reverseJournalEntry(tx, entry.id, `Void invoice ${invoice.invoiceNumber}`);
      }
      const updated = await tx.invoice.update({ where: { id: input }, data: { status: "VOID" } });
      return { id: updated.id, invoiceNumber: updated.invoiceNumber };
    }),
  ),

  deleteDraftInvoice: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const invoice = await ctx.db.invoice.findUnique({ where: { id: input } });
    if (!invoice) throw new TRPCError({ code: "NOT_FOUND" });
    if (invoice.status !== "DRAFT") {
      throw new TRPCError({ code: "CONFLICT", message: "Only draft invoices can be deleted." });
    }
    await ctx.db.invoice.delete({ where: { id: input } });
    return { ok: true };
  }),

  // ── payments ──────────────────────────────────────────────────────────────
  payments: protectedProcedure
    .input(z.object({ companyId: uuid.optional(), take: z.number().int().min(1).max(200).default(50) }).optional())
    .query(async ({ ctx, input }) => {
      const payments = await ctx.db.payment.findMany({
        where: { companyId: input?.companyId },
        orderBy: { paidAt: "desc" },
        take: input?.take ?? 50,
        include: {
          company: { select: { id: true, name: true } },
          invoice: { select: { id: true, invoiceNumber: true, totalMinor: true, taxMinor: true } },
          shares: { include: { party: { select: { id: true, name: true } } } },
        },
      });
      return payments.map((p) => {
        const amountMinor = asNumber(p.amountMinor);
        const base = splitBase(
          amountMinor,
          p.invoice ? { totalMinor: asNumber(p.invoice.totalMinor), taxMinor: asNumber(p.invoice.taxMinor) } : null,
        );
        // Who earned what is for admins (and each partner's own page).
        const visible = ctx.user.role === "ADMIN" ? p.shares : [];
        const shares = visible.map((s) => ({
          partyId: s.partyId,
          name: s.party.name,
          pct: Number(s.pct),
          amountMinor: asNumber(s.amountMinor),
        }));
        return {
          ...p,
          invoice: p.invoice ? { id: p.invoice.id, invoiceNumber: p.invoice.invoiceNumber } : null,
          amountMinor,
          baseMinor: base,
          shares,
          companyMinor: ctx.user.role === "ADMIN" ? base - shares.reduce((s, x) => s + x.amountMinor, 0) : null,
        };
      });
    }),

  createPayment: protectedProcedure.input(paymentInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const payment = await tx.payment.create({
        data: {
          companyId: input.companyId,
          invoiceId: input.invoiceId ?? null,
          amountMinor: input.amountMinor,
          paidAt: input.paidAt,
          method: input.method,
          reference: input.reference,
          notes: input.notes,
        },
      });
      await postPaymentReceived(tx, {
        id: payment.id,
        companyId: input.companyId,
        amountMinor: input.amountMinor,
        paidAt: input.paidAt,
        method: input.method,
      });
      const shares = input.shares ?? (await resolveSplit(tx, input.invoiceId)).shares;
      const split = shares.length ? await applyPaymentSplit(tx, payment.id, shares) : null;
      if (input.invoiceId) await refreshInvoiceStatus(tx, input.invoiceId);
      return {
        id: payment.id,
        amountMinor: asNumber(payment.amountMinor),
        partnersMinor: split ? split.parties.reduce((s, p) => s + p.amountMinor, 0) : 0,
        companyMinor: split ? split.companyMinor : null,
      };
    }),
  ),

  // ── expenses ──────────────────────────────────────────────────────────
  expenses: protectedProcedure
    .input(
      z
        .object({
          includeVoided: z.boolean().default(false),
          recurringExpenseId: uuid.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      await generateDueRecurringExpensesThrottled(ctx.db);
      const expenses = await ctx.db.expense.findMany({
        where: {
          ...(input?.includeVoided ? {} : { voidedAt: null }),
          ...(input?.recurringExpenseId ? { recurringExpenseId: input.recurringExpenseId } : {}),
        },
        orderBy: [{ spentAt: "desc" }, { createdAt: "desc" }],
        take: 500,
        include: {
          company: { select: { id: true, name: true } },
          categoryAccount: { select: { id: true, code: true, name: true } },
          recurringExpense: { select: { id: true, name: true } },
        },
      });
      return expenses.map((e) => ({
        ...e,
        amountMinor: asNumber(e.amountMinor),
        taxMinor: asNumber(e.taxMinor),
        taxRatePct: Number(e.taxRatePct),
        totalMinor: asNumber(e.amountMinor) + asNumber(e.taxMinor),
      }));
    }),

  createExpense: protectedProcedure.input(expenseInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const taxMinor = expenseTax(input.amountMinor, input.taxEnabled, input.taxRatePct);
      const expense = await tx.expense.create({
        data: { ...expenseData(input), taxMinor },
      });
      await postExpense(tx, {
        id: expense.id,
        companyId: input.companyId,
        categoryAccountId: input.categoryAccountId,
        amountMinor: input.amountMinor,
        taxMinor,
        method: input.method,
        spentAt: input.spentAt,
        description: input.description,
      });
      return { id: expense.id, description: expense.description };
    }),
  ),

  /**
   * Edits any expense, generated ones included: the old ledger entry is
   * reversed and the corrected one posted, so the books show both.
   */
  updateExpense: protectedProcedure
    .input(z.object({ id: uuid, data: expenseInput }))
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const existing = await tx.expense.findUnique({ where: { id: input.id } });
        if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
        if (existing.voidedAt) {
          throw new TRPCError({ code: "CONFLICT", message: "This expense was voided." });
        }
        const data = input.data;
        const taxMinor = expenseTax(data.amountMinor, data.taxEnabled, data.taxRatePct);
        await reverseExpenseEntry(tx, existing.id, `Correction: ${existing.description}`);
        const expense = await tx.expense.update({
          where: { id: existing.id },
          data: { ...expenseData(data), taxMinor },
        });
        await postExpense(tx, {
          id: expense.id,
          companyId: data.companyId,
          categoryAccountId: data.categoryAccountId,
          amountMinor: data.amountMinor,
          taxMinor,
          method: data.method,
          spentAt: data.spentAt,
          description: data.description,
        });
        return { id: expense.id, description: expense.description };
      }),
    ),

  /**
   * Voids an expense: its entry is reversed and the row kept, so a recurring
   * plan does not generate that billing date again.
   */
  voidExpense: protectedProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({ where: { id: input } });
      if (!expense) throw new TRPCError({ code: "NOT_FOUND" });
      if (expense.voidedAt) return { id: expense.id, description: expense.description };
      await reverseExpenseEntry(tx, expense.id, `Void expense: ${expense.description}`);
      await tx.expense.update({ where: { id: input }, data: { voidedAt: new Date() } });
      return { id: expense.id, description: expense.description };
    }),
  ),

  // ── recurring expenses (subscriptions) ────────────────────────────────────
  recurringExpenses: protectedProcedure.query(async ({ ctx }) => {
    await generateDueRecurringExpensesThrottled(ctx.db);
    const settings = await ctx.db.settings.findUnique({ where: { id: 1 } });
    const today = todayUtc(settings?.timezone ?? "UTC");
    const plans = await ctx.db.recurringExpense.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      include: {
        rates: { orderBy: { effectiveFrom: "asc" } },
        categoryAccount: { select: { id: true, code: true, name: true } },
        company: { select: { id: true, name: true } },
        _count: { select: { expenses: { where: { voidedAt: null } } } },
      },
    });
    return plans.map((p) => {
      const next = planNextDate(p, today);
      return {
        ...p,
        taxRatePct: Number(p.taxRatePct),
        rates: p.rates.map((r) => ({ ...r, amountMinor: asNumber(r.amountMinor) })),
        currentAmountMinor: rateOn(p.rates, today) ?? 0,
        nextDate: next,
        nextAmountMinor: next ? rateOn(p.rates, next) : null,
        generatedCount: p._count.expenses,
      };
    });
  }),

  createRecurringExpense: protectedProcedure
    .input(recurringExpenseInput)
    .mutation(async ({ ctx, input }) => {
      const { amountMinor, ...plan } = input;
      const created = await ctx.db.recurringExpense.create({
        data: {
          ...recurringData(plan),
          startDate: input.startDate,
          rates: { create: { effectiveFrom: input.startDate, amountMinor } },
        },
      });
      await generateDueRecurringExpenses(ctx.db, { planId: created.id });
      return { id: created.id, name: created.name };
    }),

  /** Plan details. Changing the price is a rate change (see below). */
  updateRecurringExpense: protectedProcedure
    .input(recurringExpenseUpdateInput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...plan } = input;
      const updated = await ctx.db.recurringExpense.update({
        where: { id },
        data: { ...recurringData(plan), startDate: plan.startDate },
      });
      // Keep the earliest rate at or before the start date.
      const first = await ctx.db.recurringExpenseRate.findFirst({
        where: { recurringExpenseId: id },
        orderBy: { effectiveFrom: "asc" },
      });
      if (first && first.effectiveFrom > plan.startDate) {
        await ctx.db.recurringExpenseRate.update({
          where: { id: first.id },
          data: { effectiveFrom: plan.startDate },
        });
      }
      await generateDueRecurringExpenses(ctx.db, { planId: id });
      return { id: updated.id, name: updated.name };
    }),

  /**
   * The price changed from `effectiveFrom`. With applyToGenerated, expenses
   * already generated from that date are corrected too (reversal + re-post).
   */
  setRecurringRate: protectedProcedure.input(recurringRateInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const plan = await tx.recurringExpense.findUnique({ where: { id: input.recurringExpenseId } });
      if (!plan) throw new TRPCError({ code: "NOT_FOUND" });
      await tx.recurringExpenseRate.upsert({
        where: {
          recurringExpenseId_effectiveFrom: {
            recurringExpenseId: input.recurringExpenseId,
            effectiveFrom: input.effectiveFrom,
          },
        },
        update: { amountMinor: input.amountMinor, note: input.note ?? null },
        create: {
          recurringExpenseId: input.recurringExpenseId,
          effectiveFrom: input.effectiveFrom,
          amountMinor: input.amountMinor,
          note: input.note ?? null,
        },
      });
      const corrected = input.applyToGenerated
        ? await applyRatesToGenerated(tx, input.recurringExpenseId, input.effectiveFrom)
        : 0;
      return { id: plan.id, name: plan.name, corrected };
    }),
  ),

  deleteRecurringRate: protectedProcedure
    .input(z.object({ id: uuid, applyToGenerated: z.boolean().default(true) }))
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const rate = await tx.recurringExpenseRate.findUnique({ where: { id: input.id } });
        if (!rate) throw new TRPCError({ code: "NOT_FOUND" });
        const count = await tx.recurringExpenseRate.count({
          where: { recurringExpenseId: rate.recurringExpenseId },
        });
        if (count <= 1) {
          throw new TRPCError({ code: "CONFLICT", message: "A plan needs at least one price." });
        }
        await tx.recurringExpenseRate.delete({ where: { id: input.id } });
        const corrected = input.applyToGenerated
          ? await applyRatesToGenerated(tx, rate.recurringExpenseId, rate.effectiveFrom)
          : 0;
        return { id: rate.recurringExpenseId, corrected };
      }),
    ),

  /** Deleting a plan keeps the expenses it generated (they lose the link). */
  deleteRecurringExpense: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const plan = await ctx.db.recurringExpense.delete({ where: { id: input } });
    return { id: plan.id, name: plan.name };
  }),

  generateRecurringExpenses: protectedProcedure.mutation(async ({ ctx }) => ({
    created: await generateDueRecurringExpenses(ctx.db),
  })),

  // ── reports ───────────────────────────────────────────────────────────────
  pnl: protectedProcedure
    .input(z.object({ from: z.coerce.date(), to: z.coerce.date() }))
    .query(({ ctx, input }) => profitAndLoss(ctx.db, input)),

  balanceSheet: protectedProcedure
    .input(z.object({ asOf: z.coerce.date() }))
    .query(async ({ ctx, input }) => {
      const sheet = await balanceSheet(ctx.db, input);
      if (ctx.user.role === "ADMIN") return sheet;
      // Members see what is owed to partners as one line, not per person.
      const partnerAccounts = new Set(
        (await ctx.db.splitParty.findMany({ select: { payableAccountId: true } })).map((p) => p.payableAccountId),
      );
      const partners = sheet.liabilities.filter((a) => partnerAccounts.has(a.accountId));
      if (!partners.length) return sheet;
      return {
        ...sheet,
        liabilities: [
          ...sheet.liabilities.filter((a) => !partnerAccounts.has(a.accountId)),
          {
            accountId: "partners",
            code: "23xx",
            name: "Owed to partners",
            type: "LIABILITY",
            balanceMinor: partners.reduce((s, a) => s + a.balanceMinor, 0),
          },
        ],
      };
    }),

  income: protectedProcedure
    .input(z.object({ from: z.coerce.date(), groupBy: z.enum(["month", "company"]) }))
    .query(({ ctx, input }) => incomeReport(ctx.db, input)),
});

function invoiceHeader(input: InvoiceDocInput) {
  return {
    companyId: input.companyId,
    contactId: input.contactId ?? null,
    contractId: input.contractId ?? null,
    projectId: input.projectId ?? null,
    issueDate: input.issueDate,
    dueDate: input.dueDate ?? null,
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
    splitTemplateId: input.splitTemplateId ?? null,
    ...documentTotals(input.sections, input.taxEnabled, input.branchCount ?? null),
  };
}

function expenseData(input: z.infer<typeof expenseInput>) {
  return {
    companyId: input.companyId ?? null,
    categoryAccountId: input.categoryAccountId,
    description: input.description,
    vendor: input.vendor ?? null,
    amountMinor: input.amountMinor,
    taxEnabled: input.taxEnabled,
    taxRatePct: input.taxEnabled ? input.taxRatePct : 0,
    method: input.method,
    spentAt: input.spentAt,
    billable: input.billable,
    receiptUrl: input.receiptUrl ?? null,
    notes: input.notes ?? null,
  };
}

function recurringData(input: Omit<z.infer<typeof recurringExpenseInput>, "amountMinor" | "startDate">) {
  return {
    name: input.name,
    vendor: input.vendor ?? null,
    categoryAccountId: input.categoryAccountId,
    companyId: input.companyId ?? null,
    cycle: input.cycle,
    intervalCount: input.cycle === "EVERY_N_MONTHS" ? input.intervalCount : 1,
    endDate: input.endDate ?? null,
    method: input.method,
    taxEnabled: input.taxEnabled,
    taxRatePct: input.taxEnabled ? input.taxRatePct : 0,
    isActive: input.isActive,
    notes: input.notes ?? null,
  };
}
