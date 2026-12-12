import { z } from "zod";

import { isoDate, moneyMinor, uuid } from "./common";
import { branchCount } from "./company";

export const contractStatuses = ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"] as const;
export const contractBillingPeriods = ["MONTHLY", "ONE_TIME", "MILESTONE"] as const;

export const contractInput = z.object({
  companyId: uuid,
  title: z.string().min(1, "Title is required").max(200),
  startDate: isoDate.optional().nullable(),
  endDate: isoDate.optional().nullable(),
  valueMinor: moneyMinor.optional().nullable(),
  billingPeriod: z.enum(contractBillingPeriods).optional().nullable(),
  monthlyAmountMinor: moneyMinor.optional().nullable(),
  /** Per-branch pricing; when both are set the monthly amount is their product. */
  pricePerBranchMinor: moneyMinor.optional().nullable(),
  branchCount: branchCount.optional().nullable(),
  status: z.enum(contractStatuses).default("DRAFT"),
  fileUrl: z.string().optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
});

export type ContractInput = z.infer<typeof contractInput>;

/** Cycles a contract can bill on (a recurring schedule). */
export const contractBillingCycles = [
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "YEARLY",
  "EVERY_N_MONTHS",
] as const;

export const contractBillingItemInput = z.object({
  id: uuid.optional(),
  contractId: uuid,
  description: z.string().trim().min(1, "Describe the charge").max(500),
  details: z.string().max(4000).optional().nullable(),
  unit: z.string().max(40).optional().nullable(),
  quantity: z.number().min(0).max(1_000_000).default(1),
  unitPriceMinor: moneyMinor,
  discountPct: z.number().min(0).max(100).default(0),
  perBranch: z.boolean().default(false),
  cycle: z.enum(contractBillingCycles).default("MONTHLY"),
  intervalCount: z.number().int().min(1).max(60).default(1),
  startDate: isoDate,
  endDate: isoDate.optional().nullable(),
  taxEnabled: z.boolean().default(true),
  taxRatePct: z.number().min(0).max(100).default(20),
  isActive: z.boolean().default(true),
});

export const contractBranchCountInput = z.object({
  contractId: uuid,
  effectiveFrom: isoDate,
  count: z.number().int().min(0).max(100_000),
  note: z.string().max(500).optional().nullable(),
});

export const contractBillingSettingsInput = z.object({
  id: uuid,
  autoInvoice: z.boolean(),
  splitTemplateId: uuid.optional().nullable(),
});
