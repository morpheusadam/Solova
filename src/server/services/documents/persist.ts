import { type Prisma } from "@prisma/client";

import { computeLine, computeTotals } from "~/lib/documents/calc";
import { type DocSection } from "~/lib/documents/types";
import { type Tx } from "~/server/db";
import { type QuotationInput } from "~/schemas/documents";

import { nextFromExisting, numberPattern } from "~/lib/documents/numbering";

/**
 * Writing quotation/invoice sections and lines. Amounts are always
 * recomputed here from quantity, price, discount and KDV — the client's
 * numbers are never trusted.
 */

type SectionInput = QuotationInput["sections"][number];

function lineData(
  line: SectionInput["lines"][number],
  index: number,
  taxEnabled: boolean,
  branchCount: number | null,
) {
  const amounts = computeLine(line, taxEnabled, branchCount);
  return {
    position: index,
    description: line.description,
    details: line.details ?? null,
    unit: line.unit ?? null,
    quantity: line.quantity,
    unitPriceMinor: line.unitPriceMinor,
    discountPct: line.discountPct,
    cycle: line.cycle,
    intervalCount: line.intervalCount,
    startDate: line.startDate ?? null,
    endDate: line.endDate ?? null,
    periodText: line.periodText ?? null,
    isIncluded: line.isIncluded,
    taxEnabled: line.taxEnabled,
    taxRatePct: line.taxRatePct,
    perBranch: line.perBranch ?? false,
    amountMinor: amounts.netMinor,
    taxMinor: amounts.taxMinor,
    translations: (line.translations ?? {}) as Prisma.InputJsonValue,
  };
}

function sectionData(section: SectionInput, index: number) {
  return {
    position: index,
    kind: section.kind,
    title: section.title ?? null,
    description: section.description ?? null,
    optionRule: section.optionRule,
    translations: (section.translations ?? {}) as Prisma.InputJsonValue,
  };
}

/** Header totals (STANDARD sections only). */
export function documentTotals(
  sections: SectionInput[],
  taxEnabled: boolean,
  branchCount: number | null,
) {
  const t = computeTotals(sections as DocSection[], taxEnabled, branchCount);
  return {
    subtotalMinor: t.subtotalMinor,
    discountMinor: t.discountMinor,
    taxMinor: t.taxMinor,
    totalMinor: t.totalMinor,
  };
}

export async function replaceQuotationSections(
  tx: Tx,
  quotationId: string,
  sections: SectionInput[],
  taxEnabled: boolean,
  branchCount: number | null,
) {
  await tx.quotationSection.deleteMany({ where: { quotationId } });
  for (const [i, section] of sections.entries()) {
    await tx.quotationSection.create({
      data: {
        ...sectionData(section, i),
        quotationId,
        lines: {
          create: section.lines.map((line, j) => ({
            ...lineData(line, j, taxEnabled, branchCount),
            productId: line.productId ?? null,
          })),
        },
      },
    });
  }
}

export async function replaceInvoiceSections(
  tx: Tx,
  invoiceId: string,
  sections: SectionInput[],
  taxEnabled: boolean,
  branchCount: number | null,
) {
  await tx.invoiceSection.deleteMany({ where: { invoiceId } });
  for (const [i, section] of sections.entries()) {
    const created = await tx.invoiceSection.create({
      data: { ...sectionData(section, i), invoiceId },
    });
    if (section.lines.length) {
      await tx.invoiceLine.createMany({
        data: section.lines.map((line, j) => ({
          ...lineData(line, j, taxEnabled, branchCount),
          invoiceId,
          sectionId: created.id,
          sourceType: line.productId ? ("PRODUCT" as const) : ("MANUAL" as const),
          sourceId: line.productId ?? null,
        })),
      });
    }
  }
}

export async function nextQuotationNumber(tx: Tx, format: string, date: Date) {
  const pattern = numberPattern(format, date);
  const rows = await tx.quotation.findMany({
    where: { number: { startsWith: pattern.prefix } },
    select: { number: true },
  });
  return nextFromExisting(pattern, rows.map((r) => r.number));
}

export async function nextInvoiceNumber(tx: Tx, format: string, date: Date) {
  const pattern = numberPattern(format, date);
  const rows = await tx.invoice.findMany({
    where: { invoiceNumber: { startsWith: pattern.prefix } },
    select: { invoiceNumber: true },
  });
  return nextFromExisting(pattern, rows.map((r) => r.invoiceNumber));
}

export async function nextContractNumber(tx: Tx, format: string, date: Date) {
  const pattern = numberPattern(format, date);
  const rows = await tx.contract.findMany({
    where: { number: { startsWith: pattern.prefix } },
    select: { number: true },
  });
  return nextFromExisting(pattern, rows.map((r) => r.number ?? ""));
}
