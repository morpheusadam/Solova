import { type Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { DEFAULT_CLAUSES } from "~/lib/documents/contract-clauses";
import { type DocLang } from "~/lib/documents/types";
import { asNumber } from "~/lib/money";
import { uuid } from "~/schemas/common";
import { contractInput } from "~/schemas/contract";
import { contractDocumentInput } from "~/schemas/documents";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { nextContractNumber } from "~/server/services/documents/persist";

export const contractRouter = createTRPCRouter({
  listByCompany: protectedProcedure.input(uuid).query(async ({ ctx, input }) => {
    const contracts = await ctx.db.contract.findMany({
      where: { companyId: input },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
    });
    return contracts.map((c) => ({
      ...c,
      valueMinor: asNumber(c.valueMinor),
      monthlyAmountMinor: asNumber(c.monthlyAmountMinor),
    }));
  }),

  /** Every contract, for the Accounting → Contracts tab. */
  list: protectedProcedure.query(async ({ ctx }) => {
    const contracts = await ctx.db.contract.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        company: { select: { id: true, name: true, currencyCode: true } },
        quotation: { select: { id: true, number: true, currencyCode: true } },
      },
    });
    return contracts.map((c) => ({
      id: c.id,
      number: c.number,
      title: c.title,
      status: c.status,
      language: c.language,
      startDate: c.startDate,
      endDate: c.endDate,
      company: c.company,
      quotation: c.quotation,
      valueMinor: asNumber(c.valueMinor),
      monthlyAmountMinor: asNumber(c.monthlyAmountMinor),
    }));
  }),

  byId: protectedProcedure.input(uuid).query(async ({ ctx, input }) => {
    const c = await ctx.db.contract.findUnique({
      where: { id: input },
      include: {
        company: { select: { id: true, name: true, currencyCode: true } },
        quotation: { select: { id: true, number: true, currencyCode: true } },
      },
    });
    if (!c) throw new TRPCError({ code: "NOT_FOUND" });
    return {
      ...c,
      valueMinor: c.valueMinor === null ? null : asNumber(c.valueMinor),
      monthlyAmountMinor: c.monthlyAmountMinor === null ? null : asNumber(c.monthlyAmountMinor),
    };
  }),

  create: protectedProcedure.input(contractInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
      const date = input.startDate ?? new Date();
      const language = settings.docDefaultLanguage as DocLang;
      return tx.contract.create({
        data: {
          ...input,
          number: await nextContractNumber(tx, settings.contractNumberFormat, date),
          language,
          body: DEFAULT_CLAUSES[language],
        },
        select: { id: true, title: true, number: true },
      });
    }),
  ),

  update: protectedProcedure
    .input(z.object({ id: uuid, data: contractInput.partial() }))
    .mutation(async ({ ctx, input }) => {
      const c = await ctx.db.contract.update({ where: { id: input.id }, data: input.data });
      return { id: c.id, title: c.title };
    }),

  /** The printable side: number, language, clauses, linked quotation, layout. */
  updateDocument: protectedProcedure
    .input(contractDocumentInput)
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const existing = await tx.contract.findUnique({ where: { id: input.id } });
        if (!existing) throw new TRPCError({ code: "NOT_FOUND" });
        let number = input.number?.trim() || existing.number;
        if (!number) {
          const settings = await tx.settings.findUniqueOrThrow({ where: { id: 1 } });
          number = await nextContractNumber(tx, settings.contractNumberFormat, existing.startDate ?? new Date());
        }
        if (input.quotationId) {
          const q = await tx.quotation.findUnique({ where: { id: input.quotationId } });
          if (!q || q.companyId !== existing.companyId) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Pick a quotation of the same company." });
          }
        }
        const c = await tx.contract.update({
          where: { id: input.id },
          data: {
            number,
            title: input.title,
            language: input.language,
            body: input.body ?? null,
            translations: (input.translations ?? {}) as Prisma.InputJsonValue,
            quotationId: input.quotationId ?? null,
            templateId: input.templateId ?? null,
            signedAt: input.signedAt ?? null,
          },
        });
        return { id: c.id, title: c.title };
      }),
    ),

  delete: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    await ctx.db.contract.delete({ where: { id: input } });
    return { ok: true };
  }),
});
