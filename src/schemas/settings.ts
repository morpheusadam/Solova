import { z } from "zod";

import { hexColor } from "./common";

const numberFormat = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^{}]*(\{(YYYY|YY|MM|DD|SEQ(:\d)?)\}[^{}]*)*$/, "Use only {YYYY} {YY} {MM} {DD} {SEQ:n} tokens");

export const themes = ["LIGHT", "DARK", "SYSTEM"] as const;

export const settingsInput = z.object({
  baseCurrency: z.string().length(3),
  locale: z.string().min(2).max(20),
  timezone: z.string().min(1).max(60),
  dateFormat: z.string().min(1).max(30),
  freelancerName: z.string().max(120),
  freelancerEmail: z.string().email().or(z.literal("")),
  invoicePrefix: z.string().min(1).max(12),
  labelPalette: z.array(hexColor).min(1).max(20),
  theme: z.enum(themes),
  appBackground: z.string().max(500).nullable(),
  appLogoUrl: z.string().max(500).nullable(),
  // business profile & documents
  docLogoUrl: z.string().max(500).nullable(),
  bizLegalName: z.string().max(200).nullable(),
  bizAddress: z.string().max(1000).nullable(),
  bizPhone: z.string().max(60).nullable(),
  bizWebsite: z.string().max(200).nullable(),
  bizTaxOffice: z.string().max(120).nullable(),
  bizTaxId: z.string().max(60).nullable(),
  bizBankDetails: z.string().max(2000).nullable(),
  docAccentColor: hexColor,
  docDefaultLanguage: z.enum(["EN", "TR", "AR"]),
  taxEnabledByDefault: z.boolean(),
  defaultTaxRatePct: z.number().min(0).max(100),
  quotationNumberFormat: numberFormat,
  invoiceNumberFormat: numberFormat,
  contractNumberFormat: numberFormat,
  quotationValidityDays: z.number().int().min(0).max(3650),
  invoiceDueDays: z.number().int().min(0).max(3650),
});

export type SettingsInput = z.infer<typeof settingsInput>;

export const changePasswordInput = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(10, "Use at least 10 characters").max(200),
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "The new password must be different",
    path: ["newPassword"],
  });
