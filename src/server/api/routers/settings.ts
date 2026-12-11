import { TRPCError } from "@trpc/server";
import argon2 from "argon2";
import { z } from "zod";

import { changePasswordInput, settingsInput } from "~/schemas/settings";
import { adminProcedure, createTRPCRouter, protectedProcedure } from "~/server/api/trpc";

export const settingsRouter = createTRPCRouter({
  get: protectedProcedure.query(async ({ ctx }) => {
    const settings =
      (await ctx.db.settings.findUnique({ where: { id: 1 } })) ??
      (await ctx.db.settings.create({ data: { id: 1 } }));
    return { ...settings, defaultTaxRatePct: Number(settings.defaultTaxRatePct) };
  }),

  /** Workspace-wide, so admins only. */
  update: adminProcedure
    .input(settingsInput.partial())
    .mutation(async ({ ctx, input }) => {
      const settings = await ctx.db.settings.update({ where: { id: 1 }, data: input });
      return { ...settings, defaultTaxRatePct: Number(settings.defaultTaxRatePct) };
    }),

  /** Full JSON export of every module — the "Export all data" backup action. Admins only. */
  exportAll: adminProcedure.mutation(async ({ ctx }) => {
    const [
      settings,
      companies,
      contracts,
      projects,
      projectNotes,
      projectCustomFields,
      boards,
      lists,
      cards,
      labels,
      cardLabels,
      checklists,
      checklistItems,
      cardComments,
      cardAttachments,
      cardActivity,
      timeEntries,
      accounts,
      journalEntries,
      journalLines,
      invoices,
      invoiceLines,
      invoiceSections,
      quotations,
      quotationSections,
      quotationLines,
      documentTemplates,
      payments,
      expenses,
      recurringExpenses,
      recurringExpenseRates,
      automationRules,
      cardTemplates,
      boardTemplates,
      users,
      cardAssignees,
      auditEvents,
    ] = await Promise.all([
      ctx.db.settings.findMany(),
      ctx.db.company.findMany(),
      ctx.db.contract.findMany(),
      ctx.db.project.findMany(),
      ctx.db.projectNote.findMany(),
      ctx.db.projectCustomField.findMany(),
      ctx.db.board.findMany(),
      ctx.db.list.findMany(),
      ctx.db.card.findMany(),
      ctx.db.label.findMany(),
      ctx.db.cardLabel.findMany(),
      ctx.db.checklist.findMany(),
      ctx.db.checklistItem.findMany(),
      ctx.db.cardComment.findMany(),
      ctx.db.cardAttachment.findMany(),
      ctx.db.cardActivity.findMany(),
      ctx.db.timeEntry.findMany(),
      ctx.db.account.findMany(),
      ctx.db.journalEntry.findMany(),
      ctx.db.journalLine.findMany(),
      ctx.db.invoice.findMany(),
      ctx.db.invoiceLine.findMany(),
      ctx.db.invoiceSection.findMany(),
      ctx.db.quotation.findMany(),
      ctx.db.quotationSection.findMany(),
      ctx.db.quotationLine.findMany(),
      ctx.db.documentTemplate.findMany(),
      ctx.db.payment.findMany(),
      ctx.db.expense.findMany(),
      ctx.db.recurringExpense.findMany(),
      ctx.db.recurringExpenseRate.findMany(),
      ctx.db.automationRule.findMany(),
      ctx.db.cardTemplate.findMany(),
      ctx.db.boardTemplate.findMany(),
      // People without their password hashes.
      ctx.db.user.findMany({
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          deactivatedAt: true,
          lastLoginAt: true,
          createdAt: true,
        },
      }),
      ctx.db.cardAssignee.findMany(),
      ctx.db.auditEvent.findMany({ orderBy: { createdAt: "asc" } }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      version: 3,
      data: {
        settings,
        companies,
        contracts,
        projects,
        projectNotes,
        projectCustomFields,
        boards,
        lists,
        cards,
        labels,
        cardLabels,
        checklists,
        checklistItems,
        cardComments,
        cardAttachments,
        cardActivity,
        timeEntries,
        accounts,
        journalEntries,
        journalLines,
        invoices,
        invoiceLines,
        invoiceSections,
        quotations,
        quotationSections,
        quotationLines,
        documentTemplates,
        payments,
        expenses,
        recurringExpenses,
        recurringExpenseRates,
        automationRules,
        cardTemplates,
        boardTemplates,
        users,
        cardAssignees,
        auditEvents,
      },
    };
  }),

  /** Signed-in user's account (for the Settings → Account panel). */
  account: protectedProcedure.query(async ({ ctx }) => {
    const user = await ctx.db.user.findUnique({
      where: { id: ctx.session.user.id },
      select: { email: true, displayName: true },
    });
    if (!user) throw new TRPCError({ code: "NOT_FOUND" });
    return user;
  }),

  changePassword: protectedProcedure
    .input(changePasswordInput)
    .mutation(async ({ ctx, input }) => {
      const user = await ctx.db.user.findUnique({ where: { id: ctx.session.user.id } });
      if (!user || !(await argon2.verify(user.passwordHash, input.currentPassword))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Current password is incorrect." });
      }
      await ctx.db.user.update({
        where: { id: user.id },
        data: { passwordHash: await argon2.hash(input.newPassword) },
      });
      return { ok: true as const };
    }),

  // ── automation rules management (Phase 9 surface lives in Settings) ──────
  automationRules: protectedProcedure.query(({ ctx }) =>
    ctx.db.automationRule.findMany({ orderBy: { createdAt: "asc" } }),
  ),

  toggleAutomationRule: adminProcedure
    .input(z.object({ id: z.string().uuid(), isEnabled: z.boolean() }))
    .mutation(({ ctx, input }) =>
      ctx.db.automationRule.update({
        where: { id: input.id },
        data: { isEnabled: input.isEnabled },
      }),
    ),
});
