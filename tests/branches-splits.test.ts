import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { computeTotals } from "~/lib/documents/calc";
import { type DocSection } from "~/lib/documents/types";
import { computeSplit, splitBase } from "~/lib/split";
import { ensureDefaultChartOfAccounts } from "~/server/services/accounting/chart-of-accounts";
import {
  generateContractInvoices,
  setContractBranchCount,
} from "~/server/services/accounting/contract-billing";
import { postPayout, postPaymentReceived } from "~/server/services/accounting/posting";
import { applyPaymentSplit, createParty, partyBalances } from "~/server/services/accounting/splits";

import { testDb, truncateAll } from "./helpers";

const line = (over: Partial<DocSection["lines"][number]> = {}): DocSection["lines"][number] => ({
  description: "Line",
  quantity: 1,
  unitPriceMinor: 10_000,
  discountPct: 0,
  cycle: "ONE_TIME",
  intervalCount: 1,
  isIncluded: false,
  taxEnabled: false,
  taxRatePct: 0,
  ...over,
});
const standard = (lines: DocSection["lines"]): DocSection[] => [
  { kind: "STANDARD", title: "", optionRule: "ANY", lines },
];

describe("per-branch pricing (pure)", () => {
  it("prices per-branch lines for one branch when the count is open", () => {
    const sections = standard([line({ perBranch: true }), line({ unitPriceMinor: 5_000 })]);
    const open = computeTotals(sections, false, null);
    expect(open.branchesOpen).toBe(true);
    expect(open.totalMinor).toBe(15_000);
  });

  it("multiplies per-branch lines by the branch count", () => {
    const sections = standard([line({ perBranch: true }), line({ unitPriceMinor: 5_000 })]);
    const five = computeTotals(sections, false, 5);
    expect(five.branchesOpen).toBe(false);
    expect(five.totalMinor).toBe(55_000);
  });
});

describe("split math (pure)", () => {
  it("takes KDV out of the split base", () => {
    expect(splitBase(12_000, { totalMinor: 12_000, taxMinor: 2_000 })).toBe(10_000);
    expect(splitBase(6_000, { totalMinor: 12_000, taxMinor: 2_000 })).toBe(5_000);
    expect(splitBase(10_000, null)).toBe(10_000);
  });

  it("gives the company the remainder, including rounding", () => {
    const r = computeSplit(1_001, [
      { partyId: "a", pct: 70 },
      { partyId: "b", pct: 15 },
    ]);
    expect(r.parties.map((p) => p.amountMinor)).toEqual([700, 150]);
    expect(r.companyMinor).toBe(151);
    expect(r.companyPct).toBe(15);
  });

  it("hands rounding to the partners when they take 100%", () => {
    const r = computeSplit(100, [
      { partyId: "a", pct: 33.333 },
      { partyId: "b", pct: 33.333 },
      { partyId: "c", pct: 33.334 },
    ]);
    expect(r.parties.reduce((s, p) => s + p.amountMinor, 0)).toBe(100);
    expect(r.companyMinor).toBe(0);
  });
});

describe("contract billing and payment splits (database)", () => {
  beforeEach(async () => {
    await truncateAll();
    await ensureDefaultChartOfAccounts(testDb);
    await testDb.settings.create({ data: { id: 1, timezone: "UTC", baseCurrency: "USD" } });
  });
  afterAll(() => testDb.$disconnect());

  it("drafts one invoice per billing date at the branch count in force, and re-prices drafts", async () => {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
    const company = await testDb.company.create({ data: { name: "Branchy", billingModel: "PER_PROJECT" } });
    const contract = await testDb.contract.create({
      data: {
        companyId: company.id,
        title: "Support",
        status: "ACTIVE",
        billingItems: {
          create: {
            description: "Support per branch",
            unitPriceMinor: 10_000,
            perBranch: true,
            cycle: "MONTHLY",
            startDate: start,
            taxEnabled: false,
            taxRatePct: 0,
          },
        },
        branchCounts: { create: { effectiveFrom: start, count: 5 } },
      },
    });

    const created = await generateContractInvoices(testDb, { contractId: contract.id, timeZone: "UTC" });
    expect(created).toHaveLength(3);
    const invoices = await testDb.invoice.findMany({ where: { contractId: contract.id }, orderBy: { issueDate: "asc" } });
    expect(invoices.map((i) => Number(i.totalMinor))).toEqual([50_000, 50_000, 50_000]);
    expect(invoices.every((i) => i.status === "DRAFT" && i.branchCount === 5)).toBe(true);

    // Running again creates nothing new.
    expect(await generateContractInvoices(testDb, { contractId: contract.id, timeZone: "UTC" })).toHaveLength(0);

    // Issue the first, then grow to 7 branches from the second billing date.
    await testDb.invoice.update({ where: { id: invoices[0]!.id }, data: { status: "SENT" } });
    const second = invoices[1]!.issueDate;
    const result = await testDb.$transaction((tx) =>
      setContractBranchCount(tx, { contractId: contract.id, effectiveFrom: second, count: 7, note: null }),
    );
    expect(result.repriced).toBe(2);
    expect(result.issued).toHaveLength(0);
    const after = await testDb.invoice.findMany({ where: { contractId: contract.id }, orderBy: { issueDate: "asc" } });
    expect(after.map((i) => Number(i.totalMinor))).toEqual([50_000, 70_000, 70_000]);

    // A change reaching back over an issued invoice reports it instead of editing it.
    const back = await testDb.$transaction((tx) =>
      setContractBranchCount(tx, { contractId: contract.id, effectiveFrom: start, count: 4, note: null }),
    );
    expect(back.issued.map((i) => i.invoiceNumber)).toEqual([invoices[0]!.invoiceNumber]);
  });

  it("splits a payment net of KDV into partner payables; payouts settle them", async () => {
    const company = await testDb.company.create({ data: { name: "Payer", billingModel: "PER_PROJECT" } });
    const [a, b] = await testDb.$transaction(async (tx) => [
      await createParty(tx, { name: "User A" }),
      await createParty(tx, { name: "User B" }),
    ]);
    const invoice = await testDb.invoice.create({
      data: {
        companyId: company.id,
        invoiceNumber: "INV-T-1",
        issueDate: new Date(),
        dueDate: new Date(),
        status: "SENT",
        currencyCode: "USD",
        subtotalMinor: 100_000,
        taxMinor: 20_000,
        totalMinor: 120_000,
      },
    });
    const payment = await testDb.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: { companyId: company.id, invoiceId: invoice.id, amountMinor: 120_000, paidAt: new Date(), method: "BANK" },
      });
      await postPaymentReceived(tx, { id: p.id, companyId: company.id, amountMinor: 120_000, paidAt: p.paidAt, method: "BANK" });
      await applyPaymentSplit(tx, p.id, [
        { partyId: a.id, pct: 70 },
        { partyId: b.id, pct: 15 },
      ]);
      return p;
    });

    let balances = await partyBalances(testDb);
    expect(balances.find((p) => p.id === a.id)?.balanceMinor).toBe(70_000);
    expect(balances.find((p) => p.id === b.id)?.balanceMinor).toBe(15_000);

    // Re-split: the old entry is reversed, the new one posted.
    await testDb.$transaction((tx) => applyPaymentSplit(tx, payment.id, [{ partyId: a.id, pct: 50 }]));
    balances = await partyBalances(testDb);
    expect(balances.find((p) => p.id === a.id)?.balanceMinor).toBe(50_000);
    expect(balances.find((p) => p.id === b.id)?.balanceMinor).toBe(0);
    expect(await testDb.paymentShare.count()).toBe(1);

    // Pay A out 30,000: owed 20,000.
    await testDb.$transaction(async (tx) => {
      const payout = await tx.payout.create({
        data: { partyId: a.id, amountMinor: 30_000, paidAt: new Date(), method: "BANK" },
      });
      await postPayout(tx, {
        id: payout.id,
        payableAccountId: a.payableAccountId,
        amountMinor: 30_000,
        paidAt: payout.paidAt,
        method: "BANK",
        memo: "test",
      });
    });
    balances = await partyBalances(testDb);
    const aRow = balances.find((p) => p.id === a.id)!;
    expect(aRow.balanceMinor).toBe(20_000);
    expect(aRow.paidOutMinor).toBe(30_000);
    expect(aRow.earnedMinor).toBe(50_000);

    // The expense side: net partner shares = 50,000.
    const expense = await testDb.account.findUniqueOrThrow({ where: { code: "5500" } });
    const lines = await testDb.journalLine.findMany({ where: { accountId: expense.id } });
    const net = lines.reduce((s, l) => s + Number(l.debitMinor) - Number(l.creditMinor), 0);
    expect(net).toBe(50_000);
  });
});
