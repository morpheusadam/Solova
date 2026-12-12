import { Prisma, type PrismaClient } from "@prisma/client";

import { computeLine, computeTotals } from "~/lib/documents/calc";
import { type DocSection } from "~/lib/documents/types";
import { asNumber } from "~/lib/money";
import { nextOccurrence, occurrencesBetween, todayUtc } from "~/lib/recurrence";
import { type Tx } from "~/server/db";
import { nextInvoiceNumber } from "~/server/services/documents/persist";

/**
 * Contract billing: the branches a contract covers over time, and the
 * recurring charges billed from it.
 *
 * Branch counts are a history (count from a date on), like a subscription's
 * seat quantity. Each billing date of a contract becomes one DRAFT invoice
 * holding a line per due billing item, priced with the branch count in force
 * on that date — so a change applies from the next billing on, and the
 * history shows what each invoice charged for. Invoices are drafts: review,
 * then issue. The unique (item, period start) on invoice lines makes
 * generation idempotent.
 *
 * Changing the count from a date re-prices DRAFT invoices on or after it;
 * issued ones are reported back so a correction can be raised for them.
 */

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);

type CountRow = { effectiveFrom: Date; count: number };

/** Branch count in force on `date` (null before the first entry). */
export function branchCountOn(rows: CountRow[], date: Date): number | null {
  let current: number | null = null;
  let at = -Infinity;
  for (const r of rows) {
    const t = r.effectiveFrom.getTime();
    if (t <= date.getTime() && t >= at) {
      current = r.count;
      at = t;
    }
  }
  return current;
}

/** Current count, or the earliest one when the history starts in the future. */
export function currentBranchCount(rows: CountRow[], today: Date): number | null {
  if (!rows.length) return null;
  return (
    branchCountOn(rows, today) ??
    [...rows].sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime())[0]!.count
  );
}

/** Recomputes an invoice's stored line amounts and totals (drafts only). */
export async function recalcInvoice(tx: Tx, invoiceId: string) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { sections: { include: { lines: true } } },
  });
  if (!invoice || invoice.status !== "DRAFT") return;
  const sections: DocSection[] = invoice.sections.map((s) => ({
    kind: s.kind,
    optionRule: s.optionRule,
    lines: s.lines.map((l) => ({
      description: l.description,
      quantity: Number(l.quantity),
      unitPriceMinor: asNumber(l.unitPriceMinor),
      discountPct: Number(l.discountPct),
      cycle: l.cycle,
      intervalCount: l.intervalCount,
      isIncluded: l.isIncluded,
      taxEnabled: l.taxEnabled,
      taxRatePct: Number(l.taxRatePct),
      perBranch: l.perBranch,
    })),
  }));
  for (const s of invoice.sections) {
    for (const l of s.lines) {
      const a = computeLine(
        {
          quantity: Number(l.quantity),
          unitPriceMinor: asNumber(l.unitPriceMinor),
          discountPct: Number(l.discountPct),
          isIncluded: l.isIncluded,
          taxEnabled: l.taxEnabled,
          taxRatePct: Number(l.taxRatePct),
          perBranch: l.perBranch,
        },
        invoice.taxEnabled,
        invoice.branchCount,
      );
      await tx.invoiceLine.update({
        where: { id: l.id },
        data: { amountMinor: a.netMinor, taxMinor: a.taxMinor },
      });
    }
  }
  const t = computeTotals(sections, invoice.taxEnabled, invoice.branchCount);
  await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      subtotalMinor: t.subtotalMinor,
      discountMinor: t.discountMinor,
      taxMinor: t.taxMinor,
      totalMinor: t.totalMinor,
    },
  });
}

/**
 * Sets the branch count from `effectiveFrom` on. Draft invoices of this
 * contract dated on/after it are re-priced; issued ones that billed another
 * count are returned so they can be corrected.
 */
/**
 * The contract's own "branches" field (and, with a price per branch, its
 * monthly amount) follows the branch count in force today.
 */
async function syncContractBranchCount(tx: Tx, contractId: string, rows: CountRow[]) {
  const settings = await tx.settings.findUnique({ where: { id: 1 }, select: { timezone: true } });
  const count = currentBranchCount(rows, todayUtc(settings?.timezone ?? "UTC"));
  const contract = await tx.contract.findUnique({
    where: { id: contractId },
    select: { branchCount: true, pricePerBranchMinor: true },
  });
  if (!contract || contract.branchCount === count) return;
  await tx.contract.update({
    where: { id: contractId },
    data: {
      branchCount: count,
      ...(contract.pricePerBranchMinor != null && count != null
        ? { monthlyAmountMinor: contract.pricePerBranchMinor * BigInt(count) }
        : {}),
    },
  });
}

export async function setContractBranchCount(
  tx: Tx,
  input: { contractId: string; effectiveFrom: Date; count: number; note?: string | null },
) {
  await tx.contractBranchCount.upsert({
    where: {
      contractId_effectiveFrom: { contractId: input.contractId, effectiveFrom: input.effectiveFrom },
    },
    update: { count: input.count, note: input.note ?? null },
    create: {
      contractId: input.contractId,
      effectiveFrom: input.effectiveFrom,
      count: input.count,
      note: input.note ?? null,
    },
  });
  return repriceContractInvoices(tx, input.contractId, input.effectiveFrom);
}

export async function repriceContractInvoices(tx: Tx, contractId: string, from: Date) {
  const rows = await tx.contractBranchCount.findMany({ where: { contractId } });
  await syncContractBranchCount(tx, contractId, rows);
  const invoices = await tx.invoice.findMany({
    where: {
      contractId,
      issueDate: { gte: from },
      status: { not: "VOID" },
      lines: { some: { perBranch: true } },
    },
    select: { id: true, invoiceNumber: true, status: true, issueDate: true, branchCount: true },
  });
  let repriced = 0;
  const issued: { id: string; invoiceNumber: string; billed: number | null; now: number | null }[] = [];
  for (const inv of invoices) {
    const count = branchCountOn(rows, inv.issueDate);
    if (count === inv.branchCount) continue;
    if (inv.status === "DRAFT") {
      await tx.invoice.update({ where: { id: inv.id }, data: { branchCount: count } });
      await recalcInvoice(tx, inv.id);
      repriced++;
    } else {
      issued.push({ id: inv.id, invoiceNumber: inv.invoiceNumber, billed: inv.branchCount, now: count });
    }
  }
  return { repriced, issued };
}

const contractInclude = {
  billingItems: { where: { isActive: true }, orderBy: { position: "asc" } },
  branchCounts: true,
  company: { select: { currencyCode: true } },
  quotation: { select: { currencyCode: true, contactId: true, projectId: true } },
} as const;
type BillableContract = Prisma.ContractGetPayload<{ include: typeof contractInclude }>;

/** Due, not yet invoiced billing dates of a contract, grouped by date. */
async function dueByDate(db: PrismaClient | Tx, contract: BillableContract, today: Date) {
  const items = contract.billingItems;
  if (!items.length) return new Map<string, { date: Date; items: typeof items }>();
  const existing = await db.invoiceLine.findMany({
    where: { contractItemId: { in: items.map((i) => i.id) } },
    select: { contractItemId: true, periodStart: true },
  });
  const have = new Set(existing.map((l) => `${l.contractItemId}:${l.periodStart ? iso(l.periodStart) : ""}`));
  const byDate = new Map<string, { date: Date; items: typeof items }>();
  for (const item of items) {
    const end = [item.endDate, contract.endDate].filter((d): d is Date => Boolean(d)).sort((a, b) => a.getTime() - b.getTime())[0];
    for (const date of occurrencesBetween(item.startDate, item.cycle, item.intervalCount, today, end)) {
      if (have.has(`${item.id}:${iso(date)}`)) continue;
      const group = byDate.get(iso(date)) ?? { date, items: [] };
      group.items.push(item);
      byDate.set(iso(date), group);
    }
  }
  return byDate;
}

async function createBillingInvoice(
  tx: Tx,
  contract: BillableContract,
  date: Date,
  items: BillableContract["billingItems"],
  settings: { invoiceNumberFormat: string; invoiceDueDays: number; baseCurrency: string },
) {
  const branchCount = branchCountOn(contract.branchCounts, date) ?? currentBranchCount(contract.branchCounts, date);
  const taxEnabled = items.some((i) => i.taxEnabled);
  const invoiceNumber = await nextInvoiceNumber(tx, settings.invoiceNumberFormat, date);
  const invoice = await tx.invoice.create({
    data: {
      companyId: contract.companyId,
      contactId: contract.quotation?.contactId ?? null,
      projectId: contract.quotation?.projectId ?? null,
      contractId: contract.id,
      quotationId: contract.quotationId,
      invoiceNumber,
      status: "DRAFT",
      issueDate: date,
      dueDate: new Date(date.getTime() + settings.invoiceDueDays * DAY),
      currencyCode: contract.quotation?.currencyCode ?? contract.company.currencyCode ?? settings.baseCurrency,
      language: contract.language,
      taxEnabled,
      branchCount,
      subject: contract.title,
      splitTemplateId: contract.splitTemplateId,
    },
  });
  const section = await tx.invoiceSection.create({
    data: { invoiceId: invoice.id, position: 0, kind: "STANDARD", optionRule: "ANY" },
  });
  for (const [position, item] of items.entries()) {
    const next = nextOccurrence(item.startDate, item.cycle, item.intervalCount, date);
    const a = computeLine(
      {
        quantity: Number(item.quantity),
        unitPriceMinor: asNumber(item.unitPriceMinor),
        discountPct: Number(item.discountPct),
        isIncluded: false,
        taxEnabled: item.taxEnabled,
        taxRatePct: Number(item.taxRatePct),
        perBranch: item.perBranch,
      },
      taxEnabled,
      branchCount,
    );
    await tx.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        sectionId: section.id,
        position,
        description: item.description,
        details: item.details,
        unit: item.unit,
        quantity: item.quantity,
        unitPriceMinor: item.unitPriceMinor,
        discountPct: item.discountPct,
        cycle: "ONE_TIME",
        intervalCount: 1,
        // The period this line pays for: this billing date until the next.
        startDate: date,
        endDate: next ? new Date(next.getTime() - DAY) : null,
        taxEnabled: item.taxEnabled,
        taxRatePct: item.taxRatePct,
        perBranch: item.perBranch,
        translations: item.translations ?? {},
        amountMinor: a.netMinor,
        taxMinor: a.taxMinor,
        sourceType: "MANUAL",
        contractItemId: item.id,
        periodStart: date,
      },
    });
  }
  await recalcInvoice(tx, invoice.id);
  return { id: invoice.id, invoiceNumber };
}

/**
 * Creates draft invoices for every due billing date of ACTIVE contracts with
 * automatic invoicing on (or of one contract, which then needs only to have
 * billing items — used by "Invoice due periods now").
 */
export async function generateContractInvoices(
  db: PrismaClient,
  opts: { contractId?: string; timeZone?: string } = {},
): Promise<{ id: string; invoiceNumber: string }[]> {
  const settings = await db.settings.findUniqueOrThrow({ where: { id: 1 } });
  const today = todayUtc(opts.timeZone ?? settings.timezone ?? "UTC");
  const contracts = await db.contract.findMany({
    where: opts.contractId
      ? { id: opts.contractId }
      : { status: "ACTIVE", autoInvoice: true, billingItems: { some: { isActive: true } } },
    include: contractInclude,
  });
  const created: { id: string; invoiceNumber: string }[] = [];
  for (const contract of contracts) {
    const due = await dueByDate(db, contract, today);
    for (const { date, items } of [...due.values()].sort((a, b) => a.date.getTime() - b.date.getTime())) {
      try {
        created.push(await db.$transaction((tx) => createBillingInvoice(tx, contract, date, items, settings)));
      } catch (error) {
        // Generated concurrently by another request — fine.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
        throw error;
      }
    }
  }
  return created;
}

let lastRun = 0;
/** Throttled variant for list queries: at most once a minute per process. */
export async function generateContractInvoicesThrottled(db: PrismaClient) {
  if (Date.now() - lastRun < 60_000) return [];
  lastRun = Date.now();
  return generateContractInvoices(db);
}

/** The next billing date and branch count, for the contract page. */
export function contractBillingSummary(
  contract: {
    endDate: Date | null;
    billingItems: { startDate: Date; cycle: Prisma.ContractBillingItemGetPayload<object>["cycle"]; intervalCount: number; endDate: Date | null; isActive: boolean }[];
    branchCounts: CountRow[];
  },
  today: Date,
) {
  const next = contract.billingItems
    .filter((i) => i.isActive)
    .map((i) => nextOccurrence(i.startDate, i.cycle, i.intervalCount, new Date(today.getTime() - DAY), i.endDate ?? contract.endDate))
    .filter((d): d is Date => Boolean(d))
    .sort((a, b) => a.getTime() - b.getTime())[0];
  return {
    nextBillingDate: next ?? null,
    branchCount: currentBranchCount(contract.branchCounts, today),
  };
}
