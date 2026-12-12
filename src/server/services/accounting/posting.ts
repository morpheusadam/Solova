import {
  type JournalReferenceType,
  type PaymentMethod,
  Prisma,
} from "@prisma/client";
import { TRPCError } from "@trpc/server";

import { type Tx } from "~/server/db";

/**
 * Double-entry posting service. All writes are balanced journal entries;
 * the DB enforces the same invariant with a deferred trigger as backstop.
 *
 * Posting recipes (documented in DECISIONS.md):
 *  invoice issued   → DR Accounts Receivable (1200) / CR Service Revenue (4100)
 *                     + CR Taxes Payable (2200) for the KDV on the invoice
 *  payment received → DR Bank (1110)              / CR Accounts Receivable (1200)
 *  expense paid     → DR expense category account  / CR Bank (1110) or Cash (1100)
 *                     + DR VAT Receivable (1300) for KDV paid on the expense
 *  expense edited   → the old entry is reversed and a new one posted
 *  revenue shared   → DR Partner Revenue Shares (5500) / CR each partner's
 *                     payable (23xx) — the partners' part of a payment, net of
 *                     KDV; what remains is the company's income
 *  partner paid out → DR the partner's payable (gross) / CR Bank (1110) or
 *                     Cash (1100) for what they receive + CR Withholding Tax
 *                     Payable (2210) for any tax withheld
 */

export const ACCOUNT_CODES = {
  cash: "1100",
  bank: "1110",
  accountsReceivable: "1200",
  vatReceivable: "1300",
  accountsPayable: "2100",
  taxesPayable: "2200",
  withholdingPayable: "2210",
  ownersEquity: "3100",
  serviceRevenue: "4100",
  productSales: "4200",
  partnerShares: "5500",
  expenseMisc: "5900",
} as const;

export interface JournalLineInput {
  accountId: string;
  debitMinor?: number;
  creditMinor?: number;
}

export interface JournalEntryInput {
  entryDate: Date;
  memo?: string;
  referenceType: JournalReferenceType;
  referenceId?: string;
  companyId?: string | null;
  lines: JournalLineInput[];
}

/** Validates balance and writes header + lines. Call inside a transaction. */
export async function postJournalEntry(tx: Tx, input: JournalEntryInput) {
  if (input.lines.length < 2) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "A journal entry needs at least two lines.",
    });
  }
  let debits = 0;
  let credits = 0;
  for (const line of input.lines) {
    const debit = line.debitMinor ?? 0;
    const credit = line.creditMinor ?? 0;
    if (debit < 0 || credit < 0 || !Number.isInteger(debit) || !Number.isInteger(credit)) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Journal amounts must be non-negative integers (minor units).",
      });
    }
    if (debit > 0 && credit > 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "A journal line is either a debit or a credit, not both.",
      });
    }
    debits += debit;
    credits += credit;
  }
  if (debits !== credits || debits === 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Journal entry is not balanced: debits ${debits} vs credits ${credits}.`,
    });
  }

  return tx.journalEntry.create({
    data: {
      entryDate: input.entryDate,
      memo: input.memo,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      companyId: input.companyId ?? null,
      lines: {
        create: input.lines.map((line) => ({
          accountId: line.accountId,
          debitMinor: BigInt(line.debitMinor ?? 0),
          creditMinor: BigInt(line.creditMinor ?? 0),
        })),
      },
    },
    include: { lines: true },
  });
}

async function accountIdByCode(tx: Tx, code: string): Promise<string> {
  const account = await tx.account.findUnique({ where: { code } });
  if (!account) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `Account ${code} is missing from the chart of accounts.`,
    });
  }
  return account.id;
}

/**
 * DR Accounts Receivable (total) / CR Service Revenue (net) / CR Taxes
 * Payable (KDV). `taxMinor` defaults to 0 for invoices without KDV.
 */
export async function postInvoiceIssued(
  tx: Tx,
  invoice: {
    id: string;
    companyId: string;
    totalMinor: number;
    taxMinor?: number;
    issueDate: Date;
    invoiceNumber: string;
  },
) {
  const tax = invoice.taxMinor ?? 0;
  const [ar, revenue, taxes] = await Promise.all([
    accountIdByCode(tx, ACCOUNT_CODES.accountsReceivable),
    accountIdByCode(tx, ACCOUNT_CODES.serviceRevenue),
    tax > 0 ? accountIdByCode(tx, ACCOUNT_CODES.taxesPayable) : Promise.resolve(null),
  ]);
  const lines: JournalLineInput[] = [
    { accountId: ar, debitMinor: invoice.totalMinor },
    { accountId: revenue, creditMinor: invoice.totalMinor - tax },
  ];
  if (taxes && tax > 0) lines.push({ accountId: taxes, creditMinor: tax });
  return postJournalEntry(tx, {
    entryDate: invoice.issueDate,
    memo: `Invoice ${invoice.invoiceNumber} issued`,
    referenceType: "INVOICE",
    referenceId: invoice.id,
    companyId: invoice.companyId,
    lines: lines.filter((l) => (l.debitMinor ?? 0) > 0 || (l.creditMinor ?? 0) > 0),
  });
}

/** DR Bank / CR Accounts Receivable for money received. */
export async function postPaymentReceived(
  tx: Tx,
  payment: { id: string; companyId: string; amountMinor: number; paidAt: Date; method: PaymentMethod },
) {
  const cashAccount =
    payment.method === "CASH" ? ACCOUNT_CODES.cash : ACCOUNT_CODES.bank;
  const [cash, ar] = await Promise.all([
    accountIdByCode(tx, cashAccount),
    accountIdByCode(tx, ACCOUNT_CODES.accountsReceivable),
  ]);
  return postJournalEntry(tx, {
    entryDate: payment.paidAt,
    memo: "Payment received",
    referenceType: "PAYMENT",
    referenceId: payment.id,
    companyId: payment.companyId,
    lines: [
      { accountId: cash, debitMinor: payment.amountMinor },
      { accountId: ar, creditMinor: payment.amountMinor },
    ],
  });
}

/**
 * DR expense category (net) + DR VAT Receivable (KDV) / CR Bank or Cash
 * (total) for an expense.
 */
export async function postExpense(
  tx: Tx,
  expense: {
    id: string;
    companyId?: string | null;
    categoryAccountId: string;
    amountMinor: number;
    taxMinor?: number;
    method?: PaymentMethod;
    spentAt: Date;
    description: string;
  },
) {
  const tax = expense.taxMinor ?? 0;
  const [paidFrom, vat] = await Promise.all([
    accountIdByCode(tx, expense.method === "CASH" ? ACCOUNT_CODES.cash : ACCOUNT_CODES.bank),
    tax > 0 ? accountIdByCode(tx, ACCOUNT_CODES.vatReceivable) : Promise.resolve(null),
  ]);
  const lines: JournalLineInput[] = [
    { accountId: expense.categoryAccountId, debitMinor: expense.amountMinor },
  ];
  if (vat && tax > 0) lines.push({ accountId: vat, debitMinor: tax });
  lines.push({ accountId: paidFrom, creditMinor: expense.amountMinor + tax });
  return postJournalEntry(tx, {
    entryDate: expense.spentAt,
    memo: `Expense: ${expense.description}`,
    referenceType: "EXPENSE",
    referenceId: expense.id,
    companyId: expense.companyId ?? null,
    lines,
  });
}

/** Reverses an expense's live ledger entry (before editing or voiding it). */
export async function reverseExpenseEntry(tx: Tx, expenseId: string, memo: string) {
  const entries = await tx.journalEntry.findMany({
    where: { referenceType: "EXPENSE", referenceId: expenseId, reversedByEntryId: null },
    include: { reverses: { select: { id: true } } },
  });
  for (const entry of entries) {
    // A reversal entry is pointed at by the original it cancels; leave it be.
    if (entry.reverses.length > 0) continue;
    await reverseJournalEntry(tx, entry.id, memo);
  }
}

/** DR Partner Revenue Shares / CR each partner's payable, for one payment. */
export async function postRevenueShares(
  tx: Tx,
  input: {
    paymentId: string;
    companyId: string;
    paidAt: Date;
    shares: { payableAccountId: string; amountMinor: number }[];
    memo: string;
  },
) {
  const shares = input.shares.filter((s) => s.amountMinor > 0);
  const total = shares.reduce((s, x) => s + x.amountMinor, 0);
  if (total <= 0) return null;
  const expense = await accountIdByCode(tx, ACCOUNT_CODES.partnerShares);
  return postJournalEntry(tx, {
    entryDate: input.paidAt,
    memo: input.memo,
    referenceType: "REVENUE_SHARE",
    referenceId: input.paymentId,
    companyId: input.companyId,
    lines: [
      { accountId: expense, debitMinor: total },
      ...shares.map((s) => ({ accountId: s.payableAccountId, creditMinor: s.amountMinor })),
    ],
  });
}

/**
 * DR the partner's payable (gross) / CR Bank or Cash (net to the partner)
 * + CR Withholding Tax Payable (the tax withheld for the tax office).
 */
export async function postPayout(
  tx: Tx,
  payout: {
    id: string;
    payableAccountId: string;
    /** Gross: the partner's balance goes down by this. */
    amountMinor: number;
    /** Part of the gross withheld as tax (0 = none). */
    taxMinor?: number;
    paidAt: Date;
    method: PaymentMethod;
    memo: string;
  },
) {
  const tax = payout.taxMinor ?? 0;
  const cash = await accountIdByCode(
    tx,
    payout.method === "CASH" ? ACCOUNT_CODES.cash : ACCOUNT_CODES.bank,
  );
  const lines = [
    { accountId: payout.payableAccountId, debitMinor: payout.amountMinor },
    { accountId: cash, creditMinor: payout.amountMinor - tax },
  ];
  if (tax > 0) {
    lines.push({
      accountId: await accountIdByCode(tx, ACCOUNT_CODES.withholdingPayable),
      creditMinor: tax,
    });
  }
  return postJournalEntry(tx, {
    entryDate: payout.paidAt,
    memo: payout.memo,
    referenceType: "PAYOUT",
    referenceId: payout.id,
    lines: lines.filter((l) => (l.debitMinor ?? l.creditMinor ?? 0) > 0),
  });
}

/**
 * A partner who owes (paid more than their shares) settles it:
 * - REPAID: DR Bank/Cash · CR their payable
 * - TRANSFERRED: DR the other partner's payable · CR theirs (the company owes
 *   the other partner less, because they were paid directly)
 * - WRITTEN_OFF: DR Partner Revenue Shares (5500) · CR their payable
 */
export async function postSettlement(
  tx: Tx,
  s: {
    id: string;
    kind: "REPAID" | "TRANSFERRED" | "WRITTEN_OFF";
    fromPayableAccountId: string;
    toPayableAccountId?: string | null;
    amountMinor: number;
    settledAt: Date;
    method: PaymentMethod;
    memo: string;
  },
) {
  let debitAccountId: string;
  if (s.kind === "REPAID") {
    debitAccountId = await accountIdByCode(tx, s.method === "CASH" ? ACCOUNT_CODES.cash : ACCOUNT_CODES.bank);
  } else if (s.kind === "TRANSFERRED") {
    if (!s.toPayableAccountId) throw new Error("A transfer needs the partner who was paid.");
    debitAccountId = s.toPayableAccountId;
  } else {
    debitAccountId = await accountIdByCode(tx, ACCOUNT_CODES.partnerShares);
  }
  return postJournalEntry(tx, {
    entryDate: s.settledAt,
    memo: s.memo,
    referenceType: "SETTLEMENT",
    referenceId: s.id,
    lines: [
      { accountId: debitAccountId, debitMinor: s.amountMinor },
      { accountId: s.fromPayableAccountId, creditMinor: s.amountMinor },
    ],
  });
}

/** Reverses every live entry posted for a record (e.g. before re-posting it). */
export async function reverseEntriesFor(
  tx: Tx,
  referenceType: JournalReferenceType,
  referenceId: string,
  memo: string,
) {
  const entries = await tx.journalEntry.findMany({
    where: { referenceType, referenceId, reversedByEntryId: null },
    include: { reverses: { select: { id: true } } },
  });
  for (const entry of entries) {
    if (entry.reverses.length > 0) continue; // a reversal itself
    await reverseJournalEntry(tx, entry.id, memo);
  }
}

/**
 * Corrections never edit history: this posts a mirror-image entry and links
 * the original to it via reversed_by_entry_id.
 */
export async function reverseJournalEntry(tx: Tx, entryId: string, memo?: string) {
  const original = await tx.journalEntry.findUnique({
    where: { id: entryId },
    include: { lines: true },
  });
  if (!original) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Journal entry not found." });
  }
  if (original.reversedByEntryId) {
    throw new TRPCError({ code: "CONFLICT", message: "Entry is already reversed." });
  }

  const reversal = await tx.journalEntry.create({
    data: {
      entryDate: new Date(),
      memo: memo ?? `Reversal of entry ${original.id}`,
      referenceType: original.referenceType,
      referenceId: original.referenceId,
      companyId: original.companyId,
      lines: {
        create: original.lines.map((line) => ({
          accountId: line.accountId,
          debitMinor: line.creditMinor,
          creditMinor: line.debitMinor,
        })),
      },
    },
  });
  await tx.journalEntry.update({
    where: { id: original.id },
    data: { reversedByEntryId: reversal.id },
  });
  return reversal;
}

/** Recomputes an invoice's status from its payments (PAID / PARTIAL / SENT). */
export async function refreshInvoiceStatus(tx: Tx, invoiceId: string) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { payments: true },
  });
  if (!invoice || invoice.status === "VOID" || invoice.status === "DRAFT") return invoice;

  const paid = invoice.payments.reduce(
    (sum, p) => sum + Number(p.amountMinor),
    0,
  );
  const total = Number(invoice.totalMinor);
  const status =
    paid >= total && total > 0
      ? "PAID"
      : paid > 0
        ? "PARTIAL"
        : invoice.dueDate && invoice.dueDate < new Date()
          ? "OVERDUE"
          : "SENT";
  return tx.invoice.update({ where: { id: invoiceId }, data: { status } });
}

export type PostedJournalEntry = Prisma.PromiseReturnType<typeof postJournalEntry>;
