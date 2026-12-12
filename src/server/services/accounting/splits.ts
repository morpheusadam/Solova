import { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";

import { asNumber } from "~/lib/money";
import { computeSplit, type ShareInput, sharesTotalPct, splitBase } from "~/lib/split";
import { type Tx } from "~/server/db";

import { postRevenueShares, reverseEntriesFor } from "./posting";

/**
 * Payment splits. Each partner has a payable account (23xx) holding what the
 * company owes them; a payment moves their share there (as the expense
 * "Partner Revenue Shares"), a payout takes it out. The company's income is
 * what stays in revenue — the P&L's net — and the balance sheet shows each
 * partner's open balance.
 */

/** Creates a partner and their payable account under Liabilities. */
export async function createParty(tx: Tx, input: { name: string; userId?: string | null }) {
  const parent = await tx.account.findUnique({ where: { code: "2000" } });
  const used = await tx.account.findMany({
    where: { code: { startsWith: "23" } },
    select: { code: true },
  });
  const taken = new Set(used.map((a) => a.code));
  let code = "";
  for (let n = 1; n < 100; n++) {
    const candidate = `23${String(n).padStart(2, "0")}`;
    if (!taken.has(candidate)) {
      code = candidate;
      break;
    }
  }
  if (!code) throw new TRPCError({ code: "CONFLICT", message: "No free 23xx account code left." });
  const account = await tx.account.create({
    data: {
      code,
      name: `Partner payable – ${input.name}`,
      type: "LIABILITY",
      normalBalance: "CREDIT",
      parentId: parent?.id ?? null,
    },
  });
  return tx.splitParty.create({
    data: { name: input.name, userId: input.userId ?? null, payableAccountId: account.id },
  });
}

export function validateShares(shares: ShareInput[]) {
  const ids = new Set<string>();
  for (const s of shares) {
    if (ids.has(s.partyId)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "A partner appears twice in the split." });
    }
    ids.add(s.partyId);
  }
  if (sharesTotalPct(shares) > 100) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Shares add up to more than 100%." });
  }
}

type TemplateWithShares = Prisma.SplitTemplateGetPayload<{ include: { shares: true } }>;
const toShares = (t: TemplateWithShares | null) =>
  t ? t.shares.map((s) => ({ partyId: s.partyId, pct: Number(s.pct) })) : [];

/**
 * The split a payment gets by default: its invoice's, else the invoice's
 * contract's, else the workspace default, else none (all company).
 */
export async function resolveSplit(tx: Tx, invoiceId: string | null | undefined) {
  const include = { shares: { orderBy: { position: "asc" } } } as const;
  if (invoiceId) {
    const invoice = await tx.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        splitTemplate: { include },
        contract: { include: { splitTemplate: { include } } },
      },
    });
    if (invoice?.splitTemplate) {
      return { source: "invoice" as const, template: invoice.splitTemplate, shares: toShares(invoice.splitTemplate) };
    }
    if (invoice?.contract?.splitTemplate) {
      const t = invoice.contract.splitTemplate;
      return { source: "contract" as const, template: t, shares: toShares(t) };
    }
  }
  const fallback = await tx.splitTemplate.findFirst({ where: { isDefault: true }, include });
  if (fallback) return { source: "default" as const, template: fallback, shares: toShares(fallback) };
  return { source: "none" as const, template: null, shares: [] as ShareInput[] };
}

/**
 * Records a payment's split and posts it (replacing any earlier split of the
 * same payment: that entry is reversed first).
 */
export async function applyPaymentSplit(tx: Tx, paymentId: string, shares: ShareInput[]) {
  validateShares(shares);
  const payment = await tx.payment.findUnique({
    where: { id: paymentId },
    include: { invoice: { select: { totalMinor: true, taxMinor: true, invoiceNumber: true } } },
  });
  if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found." });

  await reverseEntriesFor(tx, "REVENUE_SHARE", paymentId, "Split changed");
  await tx.paymentShare.deleteMany({ where: { paymentId } });

  const base = splitBase(
    asNumber(payment.amountMinor),
    payment.invoice
      ? { totalMinor: asNumber(payment.invoice.totalMinor), taxMinor: asNumber(payment.invoice.taxMinor) }
      : null,
  );
  const split = computeSplit(base, shares);
  const parties = await tx.splitParty.findMany({
    where: { id: { in: split.parties.map((p) => p.partyId) } },
  });
  const byId = new Map(parties.map((p) => [p.id, p]));

  for (const p of split.parties) {
    if (!byId.has(p.partyId)) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown partner in split." });
    await tx.paymentShare.create({
      data: { paymentId, partyId: p.partyId, pct: p.pct, amountMinor: p.amountMinor },
    });
  }
  await postRevenueShares(tx, {
    paymentId,
    companyId: payment.companyId,
    paidAt: payment.paidAt,
    memo: `Revenue split${payment.invoice ? ` · ${payment.invoice.invoiceNumber}` : ""}: ${split.parties
      .map((p) => `${byId.get(p.partyId)!.name} ${p.pct}%`)
      .join(", ")}`,
    shares: split.parties.map((p) => ({
      payableAccountId: byId.get(p.partyId)!.payableAccountId,
      amountMinor: p.amountMinor,
    })),
  });
  return split;
}

/** Each partner's earned, paid-out and open balance (from the ledger). */
export async function partyBalances(tx: Tx) {
  const parties = await tx.splitParty.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: {
      user: { select: { id: true, displayName: true, avatarUrl: true } },
      payableAccount: { select: { id: true, code: true } },
    },
  });
  const ids = parties.map((p) => p.payableAccountId);
  const rows = ids.length
    ? await tx.$queryRaw<{ accountId: string; credit: bigint; debit: bigint }[]>(Prisma.sql`
        SELECT l."account_id" AS "accountId",
               SUM(l."credit_minor")::bigint AS credit,
               SUM(l."debit_minor")::bigint AS debit
          FROM "journal_lines" l
          JOIN "journal_entries" e ON e."id" = l."entry_id"
         WHERE l."account_id" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
           AND e."is_posted"
         GROUP BY l."account_id"`)
    : [];
  const [paid, settledFrom, receivedFrom] = await Promise.all([
    tx.payout.groupBy({ by: ["partyId"], _sum: { amountMinor: true } }),
    tx.partnerSettlement.groupBy({ by: ["fromPartyId"], _sum: { amountMinor: true } }),
    tx.partnerSettlement.groupBy({
      by: ["toPartyId"],
      where: { toPartyId: { not: null } },
      _sum: { amountMinor: true },
    }),
  ]);
  const paidById = new Map(paid.map((p) => [p.partyId, asNumber(p._sum.amountMinor ?? 0)]));
  const settledById = new Map(settledFrom.map((p) => [p.fromPartyId, asNumber(p._sum.amountMinor ?? 0)]));
  const receivedById = new Map(receivedFrom.map((p) => [p.toPartyId!, asNumber(p._sum.amountMinor ?? 0)]));
  const byAccount = new Map(rows.map((r) => [r.accountId, r]));
  return parties.map((p) => {
    const r = byAccount.get(p.payableAccountId);
    // Positive: the company owes the partner. Negative: the partner owes.
    const balance = r ? Number(r.credit) - Number(r.debit) : 0;
    // Paid to them: payouts plus what other partners paid them directly.
    const paidOut = (paidById.get(p.id) ?? 0) + (receivedById.get(p.id) ?? 0);
    // Debt they settled (repaid, paid on to another partner or forgiven).
    const settled = settledById.get(p.id) ?? 0;
    return {
      id: p.id,
      name: p.name,
      isActive: p.isActive,
      user: p.user,
      accountCode: p.payableAccount.code,
      payableAccountId: p.payableAccountId,
      earnedMinor: balance + paidOut - settled,
      paidOutMinor: paidOut,
      settledMinor: settled,
      balanceMinor: balance,
      owesMinor: balance < 0 ? -balance : 0,
    };
  });
}
