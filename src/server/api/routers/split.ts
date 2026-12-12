import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { asNumber, formatMinor } from "~/lib/money";
import { payoutTax } from "~/lib/split";
import { sharesInput } from "~/schemas/accounting";
import { uuid } from "~/schemas/common";
import {
  payoutInput,
  settlementInput,
  splitPartyInput,
  splitPartyUpdateInput,
  splitTemplateInput,
} from "~/schemas/split";
import { adminProcedure, createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { postPayout, postSettlement, reverseEntriesFor } from "~/server/services/accounting/posting";
import {
  applyPaymentSplit,
  createParty,
  partyBalances,
  resolveSplit,
  validateShares,
} from "~/server/services/accounting/splits";

/**
 * Partners, split templates, per-payment splits and payouts. Who earns what
 * is visible to admins only; a partner sees their own figures in `mine`.
 */
export const splitRouter = createTRPCRouter({
  /** Names only, for split pickers (no amounts). */
  partyNames: protectedProcedure.query(({ ctx }) =>
    ctx.db.splitParty.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, name: true, isActive: true },
    }),
  ),

  /** The signed-in user's own earnings, if they are a partner. Nobody else's. */
  mine: protectedProcedure.query(async ({ ctx }) => {
    const party = await ctx.db.splitParty.findUnique({ where: { userId: ctx.user.id } });
    if (!party) return null;
    const [balance] = (await partyBalances(ctx.db)).filter((p) => p.id === party.id);
    const [shares, payouts, settings] = await Promise.all([
      ctx.db.paymentShare.findMany({
        where: { partyId: party.id },
        orderBy: { payment: { paidAt: "desc" } },
        include: {
          payment: {
            select: {
              paidAt: true,
              amountMinor: true,
              company: { select: { name: true } },
              invoice: { select: { invoiceNumber: true } },
            },
          },
        },
      }),
      ctx.db.payout.findMany({ where: { partyId: party.id }, orderBy: { paidAt: "desc" } }),
      ctx.db.settings.findUnique({ where: { id: 1 }, select: { baseCurrency: true } }),
    ]);
    const settlements = await ctx.db.partnerSettlement.findMany({
      where: { OR: [{ fromPartyId: party.id }, { toPartyId: party.id }] },
      orderBy: [{ settledAt: "desc" }, { createdAt: "desc" }],
      include: { fromParty: { select: { name: true } }, toParty: { select: { name: true } } },
    });
    return {
      name: party.name,
      currencyCode: settings?.baseCurrency ?? "USD",
      earnedMinor: balance?.earnedMinor ?? 0,
      paidOutMinor: balance?.paidOutMinor ?? 0,
      balanceMinor: balance?.balanceMinor ?? 0,
      owesMinor: balance?.owesMinor ?? 0,
      settledMinor: balance?.settledMinor ?? 0,
      settlements: settlements.map((x) => ({
        id: x.id,
        kind: x.kind,
        settledAt: x.settledAt,
        amountMinor: asNumber(x.amountMinor),
        // Did this partner settle a debt, or receive money from another partner?
        direction: x.fromPartyId === party.id ? ("out" as const) : ("in" as const),
        otherParty: x.fromPartyId === party.id ? (x.toParty?.name ?? null) : x.fromParty.name,
      })),
      shares: shares.map((s) => ({
        id: s.id,
        paidAt: s.payment.paidAt,
        company: s.payment.company.name,
        invoiceNumber: s.payment.invoice?.invoiceNumber ?? null,
        paymentMinor: asNumber(s.payment.amountMinor),
        pct: Number(s.pct),
        amountMinor: asNumber(s.amountMinor),
      })),
      payouts: payouts.map((p) => ({
        id: p.id,
        paidAt: p.paidAt,
        method: p.method,
        reference: p.reference,
        amountMinor: asNumber(p.amountMinor),
        taxMinor: asNumber(p.taxMinor),
        taxRatePct: p.taxRatePct === null ? null : Number(p.taxRatePct),
        netMinor: asNumber(p.amountMinor) - asNumber(p.taxMinor),
      })),
    };
  }),

  parties: adminProcedure.query(({ ctx }) => partyBalances(ctx.db)),

  createParty: adminProcedure.input(splitPartyInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      if (input.userId) {
        const existing = await tx.splitParty.findUnique({ where: { userId: input.userId } });
        if (existing) throw new TRPCError({ code: "CONFLICT", message: `${existing.name} is already a partner.` });
      }
      const party = await createParty(tx, input);
      return { id: party.id, name: party.name };
    }),
  ),

  updateParty: adminProcedure.input(splitPartyUpdateInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      if (input.userId) {
        const taken = await tx.splitParty.findUnique({ where: { userId: input.userId } });
        if (taken && taken.id !== input.id) {
          throw new TRPCError({ code: "CONFLICT", message: `That team member is already ${taken.name}.` });
        }
      }
      const party = await tx.splitParty.update({
        where: { id: input.id },
        data: { name: input.name, isActive: input.isActive, userId: input.userId ?? null },
      });
      await tx.account.update({
        where: { id: party.payableAccountId },
        data: { name: `Partner payable – ${input.name}` },
      });
      return { id: party.id, name: party.name };
    }),
  ),

  /** Only partners who never received a share can be removed; others are deactivated. */
  deleteParty: adminProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const party = await tx.splitParty.findUnique({
        where: { id: input },
        include: {
          _count: { select: { paymentShares: true, payouts: true, settlementsFrom: true, settlementsTo: true } },
        },
      });
      if (!party) throw new TRPCError({ code: "NOT_FOUND" });
      const c = party._count;
      if (c.paymentShares || c.payouts || c.settlementsFrom || c.settlementsTo) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "This partner has history in the books — deactivate them instead.",
        });
      }
      await tx.splitParty.delete({ where: { id: input } });
      const lines = await tx.journalLine.count({ where: { accountId: party.payableAccountId } });
      if (!lines) await tx.account.delete({ where: { id: party.payableAccountId } });
      return { id: party.id, name: party.name };
    }),
  ),

  templates: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.splitTemplate.findMany({
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
      include: {
        shares: { orderBy: { position: "asc" }, include: { party: { select: { id: true, name: true } } } },
        _count: { select: { invoices: true, contracts: true } },
      },
    });
    return rows.map((t) => ({
      id: t.id,
      name: t.name,
      isDefault: t.isDefault,
      shares: t.shares.map((s) => ({ partyId: s.partyId, name: s.party.name, pct: Number(s.pct) })),
      usedBy: t._count.invoices + t._count.contracts,
    }));
  }),

  saveTemplate: adminProcedure.input(splitTemplateInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      validateShares(input.shares);
      if (input.isDefault) await tx.splitTemplate.updateMany({ data: { isDefault: false } });
      const shares = {
        create: input.shares
          .filter((s) => s.pct > 0)
          .map((s, position) => ({ partyId: s.partyId, pct: s.pct, position })),
      };
      const t = input.id
        ? await tx.splitTemplate.update({
            where: { id: input.id },
            data: { name: input.name, isDefault: input.isDefault, shares: { deleteMany: {}, ...shares } },
          })
        : await tx.splitTemplate.create({ data: { name: input.name, isDefault: input.isDefault, shares } });
      return { id: t.id, name: t.name };
    }),
  ),

  deleteTemplate: adminProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    const t = await ctx.db.splitTemplate.delete({ where: { id: input } });
    return { id: t.id, name: t.name };
  }),

  /** The split a new payment for this invoice would get, for the payment form. */
  resolve: protectedProcedure
    .input(z.object({ invoiceId: uuid.optional().nullable() }))
    .query(async ({ ctx, input }) => {
      const r = await resolveSplit(ctx.db, input.invoiceId);
      const invoice = input.invoiceId
        ? await ctx.db.invoice.findUnique({
            where: { id: input.invoiceId },
            select: { totalMinor: true, taxMinor: true },
          })
        : null;
      return {
        source: r.source,
        templateName: r.template?.name ?? null,
        shares: r.shares,
        invoice: invoice
          ? { totalMinor: asNumber(invoice.totalMinor), taxMinor: asNumber(invoice.taxMinor) }
          : null,
      };
    }),

  /** Re-splits a recorded payment (the old split entry is reversed). */
  updatePaymentShares: adminProcedure
    .input(z.object({ paymentId: uuid, shares: sharesInput }))
    .mutation(({ ctx, input }) =>
      ctx.db.$transaction(async (tx) => {
        const split = await applyPaymentSplit(tx, input.paymentId, input.shares);
        return { id: input.paymentId, companyMinor: split.companyMinor };
      }),
    ),

  payouts: adminProcedure
    .input(z.object({ partyId: uuid.optional() }).optional())
    .query(async ({ ctx, input }) => {
      const rows = await ctx.db.payout.findMany({
        where: { partyId: input?.partyId },
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
        take: 200,
        include: { party: { select: { id: true, name: true } } },
      });
      return rows.map((p) => ({
        ...p,
        amountMinor: asNumber(p.amountMinor),
        taxMinor: asNumber(p.taxMinor),
        taxRatePct: p.taxRatePct === null ? null : Number(p.taxRatePct),
        netMinor: asNumber(p.amountMinor) - asNumber(p.taxMinor),
      }));
    }),

  /** Recent shares a partner received, for their statement. */
  shares: adminProcedure.input(z.object({ partyId: uuid })).query(async ({ ctx, input }) => {
    const rows = await ctx.db.paymentShare.findMany({
      where: { partyId: input.partyId },
      orderBy: { payment: { paidAt: "desc" } },
      take: 200,
      include: {
        payment: {
          select: {
            id: true,
            paidAt: true,
            amountMinor: true,
            company: { select: { name: true } },
            invoice: { select: { id: true, invoiceNumber: true } },
          },
        },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      pct: Number(r.pct),
      amountMinor: asNumber(r.amountMinor),
      paidAt: r.payment.paidAt,
      paymentAmountMinor: asNumber(r.payment.amountMinor),
      company: r.payment.company.name,
      invoice: r.payment.invoice,
    }));
  }),

  createPayout: adminProcedure.input(payoutInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const party = await tx.splitParty.findUnique({ where: { id: input.partyId } });
      if (!party) throw new TRPCError({ code: "NOT_FOUND" });
      const taxRatePct = input.taxRatePct && input.taxRatePct > 0 ? input.taxRatePct : null;
      const taxMinor = payoutTax(input.amountMinor, taxRatePct);
      const payout = await tx.payout.create({
        data: {
          partyId: input.partyId,
          amountMinor: input.amountMinor,
          taxRatePct,
          taxMinor,
          paidAt: input.paidAt,
          method: input.method,
          reference: input.reference ?? null,
          notes: input.notes ?? null,
        },
      });
      await postPayout(tx, {
        id: payout.id,
        payableAccountId: party.payableAccountId,
        amountMinor: input.amountMinor,
        taxMinor,
        paidAt: input.paidAt,
        method: input.method,
        memo: taxMinor
          ? `Payout to ${party.name} (${taxRatePct}% tax withheld)`
          : `Payout to ${party.name}`,
      });
      return { id: payout.id, amountMinor: input.amountMinor, taxMinor, netMinor: input.amountMinor - taxMinor };
    }),
  ),

  /** Undo a payout recorded by mistake: its entry is reversed. */
  deletePayout: adminProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const payout = await tx.payout.findUnique({ where: { id: input } });
      if (!payout) throw new TRPCError({ code: "NOT_FOUND" });
      await reverseEntriesFor(tx, "PAYOUT", payout.id, "Payout removed");
      await tx.payout.delete({ where: { id: input } });
      return { id: payout.id };
    }),
  ),

  /** Settlements of partners' debts, newest first. */
  settlements: adminProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.partnerSettlement.findMany({
      orderBy: [{ settledAt: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        fromParty: { select: { id: true, name: true } },
        toParty: { select: { id: true, name: true } },
      },
    });
    return rows.map((x) => ({ ...x, amountMinor: asNumber(x.amountMinor) }));
  }),

  /**
   * A partner was paid more than their shares (typically a payment was
   * re-split after a payout) and now owes. Settle it: they repay the company,
   * pay another partner the company owes, or the company writes it off.
   */
  createSettlement: adminProcedure.input(settlementInput).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const balances = await partyBalances(tx);
      const from = balances.find((b) => b.id === input.fromPartyId);
      if (!from) throw new TRPCError({ code: "NOT_FOUND" });
      const settings = await tx.settings.findUnique({ where: { id: 1 }, select: { baseCurrency: true } });
      const money = (minor: number) => formatMinor(minor, settings?.baseCurrency ?? "USD");
      if (from.owesMinor <= 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `${from.name} doesn't owe anything.` });
      }
      if (input.amountMinor > from.owesMinor) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `${from.name} owes ${money(from.owesMinor)} — settle at most that.`,
        });
      }
      let to: (typeof balances)[number] | undefined;
      if (input.kind === "TRANSFERRED") {
        to = balances.find((b) => b.id === input.toPartyId);
        if (!to) throw new TRPCError({ code: "NOT_FOUND", message: "Partner not found." });
        if (input.amountMinor > Math.max(0, to.balanceMinor)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `The company owes ${to.name} ${money(Math.max(0, to.balanceMinor))} — transfer at most that.`,
          });
        }
      }
      const row = await tx.partnerSettlement.create({
        data: {
          kind: input.kind,
          fromPartyId: input.fromPartyId,
          toPartyId: input.kind === "TRANSFERRED" ? input.toPartyId! : null,
          amountMinor: input.amountMinor,
          settledAt: input.settledAt,
          method: input.method,
          reference: input.reference ?? null,
          notes: input.notes ?? null,
        },
      });
      const memo =
        input.kind === "REPAID"
          ? `${from.name} repaid the company`
          : input.kind === "TRANSFERRED"
            ? `${from.name} paid ${to!.name} directly`
            : `Written off: overpaid to ${from.name}`;
      await postSettlement(tx, {
        id: row.id,
        kind: input.kind,
        fromPayableAccountId: from.payableAccountId,
        toPayableAccountId: to?.payableAccountId ?? null,
        amountMinor: input.amountMinor,
        settledAt: input.settledAt,
        method: input.method,
        memo,
      });
      return { id: row.id };
    }),
  ),

  /** Undo a settlement recorded by mistake: its entry is reversed. */
  deleteSettlement: adminProcedure.input(uuid).mutation(({ ctx, input }) =>
    ctx.db.$transaction(async (tx) => {
      const row = await tx.partnerSettlement.findUnique({ where: { id: input } });
      if (!row) throw new TRPCError({ code: "NOT_FOUND" });
      await reverseEntriesFor(tx, "SETTLEMENT", row.id, "Settlement removed");
      await tx.partnerSettlement.delete({ where: { id: input } });
      return { id: row.id };
    }),
  ),

  /**
   * Money in vs. where it went, for a period: payments received, the KDV in
   * them, partners' shares and what the company kept.
   */
  overview: adminProcedure
    .input(z.object({ from: z.coerce.date(), to: z.coerce.date() }))
    .query(async ({ ctx, input }) => {
      const payments = await ctx.db.payment.findMany({
        where: { paidAt: { gte: input.from, lte: input.to } },
        include: {
          invoice: { select: { totalMinor: true, taxMinor: true } },
          shares: { select: { partyId: true, amountMinor: true } },
        },
      });
      let receivedMinor = 0;
      let taxMinor = 0;
      let partnersMinor = 0;
      const byParty = new Map<string, number>();
      for (const p of payments) {
        const amount = asNumber(p.amountMinor);
        receivedMinor += amount;
        if (p.invoice && asNumber(p.invoice.taxMinor) > 0 && asNumber(p.invoice.totalMinor) > 0) {
          taxMinor += Math.round((amount * asNumber(p.invoice.taxMinor)) / asNumber(p.invoice.totalMinor));
        }
        for (const s of p.shares) {
          const a = asNumber(s.amountMinor);
          partnersMinor += a;
          byParty.set(s.partyId, (byParty.get(s.partyId) ?? 0) + a);
        }
      }
      const parties = await ctx.db.splitParty.findMany({ select: { id: true, name: true } });
      return {
        receivedMinor,
        taxMinor,
        partnersMinor,
        companyMinor: receivedMinor - taxMinor - partnersMinor,
        byParty: parties
          .map((p) => ({ id: p.id, name: p.name, amountMinor: byParty.get(p.id) ?? 0 }))
          .filter((p) => p.amountMinor > 0),
      };
    }),
});
