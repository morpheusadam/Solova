import { z } from "zod";

import { paymentMethods, sharesInput } from "./accounting";
import { isoDate, moneyMinor, uuid } from "./common";

export const splitPartyInput = z.object({
  name: z.string().trim().min(1, "Name the partner").max(120),
  userId: uuid.optional().nullable(),
});

export const splitPartyUpdateInput = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(120),
  isActive: z.boolean(),
  /** The team member who sees these earnings under "My earnings". */
  userId: uuid.optional().nullable(),
});

export const splitTemplateInput = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, "Name the split").max(120),
  isDefault: z.boolean().default(false),
  shares: sharesInput,
});

export const payoutInput = z.object({
  partyId: uuid,
  amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
  paidAt: isoDate,
  method: z.enum(paymentMethods).default("BANK"),
  reference: z.string().max(200).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  /** Withholding tax taken out of the amount (null/0 = no tax). */
  taxRatePct: z.number().min(0).max(100).optional().nullable(),
});

export const settlementKinds = ["REPAID", "TRANSFERRED", "WRITTEN_OFF"] as const;

/** Settle what a partner owes after being paid more than their shares. */
export const settlementInput = z
  .object({
    kind: z.enum(settlementKinds),
    fromPartyId: uuid,
    toPartyId: uuid.optional().nullable(),
    amountMinor: moneyMinor.refine((v) => v > 0, "Amount must be positive"),
    settledAt: isoDate,
    method: z.enum(paymentMethods).default("BANK"),
    reference: z.string().max(200).optional().nullable(),
    notes: z.string().max(2000).optional().nullable(),
  })
  .refine((v) => v.kind !== "TRANSFERRED" || Boolean(v.toPartyId), {
    message: "Pick the partner who was paid",
    path: ["toPartyId"],
  })
  .refine((v) => v.toPartyId !== v.fromPartyId, {
    message: "Pick a different partner",
    path: ["toPartyId"],
  });
