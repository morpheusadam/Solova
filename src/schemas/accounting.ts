import { z } from "zod";

import { isoDate, moneyMinor, uuid } from "./common";

export const accountTypes = ["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"] as const;
export const invoiceStatuses = ["DRAFT", "SENT", "PAID", "PARTIAL", "OVERDUE", "VOID"] as const;
export const paymentMethods = ["BANK", "CASH", "CARD", "CRYPTO", "OTHER"] as const;

export const accountInput = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(200),
  type: z.enum(accountTypes),
  parentId: uuid.optional().nullable(),
});

export const journalLineInput = z.object({
  accountId: uuid,
  debitMinor: moneyMinor.default(0),
  creditMinor: moneyMinor.default(0),
});

export const journalEntryInput = z.object({
  entryDate: isoDate,
  memo: z.string().max(1000).optional(),
  companyId: uuid.optional().nullable(),
  lines: z.array(journalLineInput).min(2, "At least two lines"),
});

export const shareInput = z.object({
  partyId: uuid,
  pct: z.number().min(0).max(100),
});

/** Explicit split for one payment; an empty list keeps it all for the company. */
export const sharesInput = z.array(shareInput).max(20);

export const paymentInput = z.object({
  companyId: uuid,
  invoiceId: uuid.optional().nullable(),
  amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
  paidAt: isoDate,
  method: z.enum(paymentMethods).default("BANK"),
  reference: z.string().max(200).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  /** Left out: the invoice's / contract's / default split applies. */
  shares: sharesInput.optional(),
});

export const expenseInput = z.object({
  companyId: uuid.optional().nullable(),
  categoryAccountId: uuid,
  description: z.string().trim().min(1).max(500),
  vendor: z.string().max(200).optional().nullable(),
  /** Net amount, before KDV. */
  amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
  taxEnabled: z.boolean().default(false),
  taxRatePct: z.number().min(0).max(100).default(0),
  method: z.enum(paymentMethods).default("BANK"),
  spentAt: isoDate,
  billable: z.boolean().default(false),
  receiptUrl: z.string().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
});

export const recurringCycles = [
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "YEARLY",
  "EVERY_N_MONTHS",
] as const;

const recurringFields = {
  name: z.string().trim().min(1).max(200),
  vendor: z.string().max(200).optional().nullable(),
  categoryAccountId: uuid,
  companyId: uuid.optional().nullable(),
  cycle: z.enum(recurringCycles).default("MONTHLY"),
  intervalCount: z.number().int().min(1).max(60).default(1),
  endDate: isoDate.optional().nullable(),
  method: z.enum(paymentMethods).default("BANK"),
  taxEnabled: z.boolean().default(false),
  taxRatePct: z.number().min(0).max(100).default(0),
  isActive: z.boolean().default(true),
  notes: z.string().max(2000).optional().nullable(),
};

export const recurringExpenseInput = z.object({
  ...recurringFields,
  startDate: isoDate,
  /** Net price per billing date at the start. */
  amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
});

/** Plan details; prices change through rates instead. */
export const recurringExpenseUpdateInput = z.object({
  id: uuid,
  ...recurringFields,
  startDate: isoDate,
});

export const recurringRateInput = z.object({
  recurringExpenseId: uuid,
  effectiveFrom: isoDate,
  amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
  note: z.string().max(500).optional().nullable(),
  /** Also re-post expenses already generated on or after effectiveFrom. */
  applyToGenerated: z.boolean().default(true),
});
