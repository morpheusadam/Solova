import argon2 from "argon2";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { appRouter } from "~/server/api/root";
import { createCallerFactory } from "~/server/api/trpc";
import { ensureDefaultChartOfAccounts } from "~/server/services/accounting/chart-of-accounts";

import { testDb, truncateAll } from "./helpers";

vi.mock("~/server/auth", () => ({ auth: async () => null, getCurrentUser: async () => null }));

const createCaller = createCallerFactory(appRouter);

/** Credit − debit over every posted line of an account. */
async function creditBalance(code: string) {
  const acct = await testDb.account.findUniqueOrThrow({ where: { code } });
  const lines = await testDb.journalLine.findMany({ where: { accountId: acct.id, entry: { isPosted: true } } });
  return lines.reduce((s, l) => s + Number(l.creditMinor) - Number(l.debitMinor), 0);
}

describe("a partner who owes after a re-split", () => {
  beforeEach(async () => {
    await truncateAll();
    await ensureDefaultChartOfAccounts(testDb);
    await testDb.settings.create({ data: { id: 1, timezone: "UTC", baseCurrency: "USD" } });
  });
  afterAll(() => testDb.$disconnect());

  async function setup() {
    const admin = await testDb.user.create({
      data: { email: "owner", displayName: "Owner", role: "ADMIN", passwordHash: await argon2.hash("not-used-123") },
    });
    const boss = createCaller({
      db: testDb,
      headers: new Headers(),
      session: { user: { id: admin.id }, expires: new Date(Date.now() + 3600_000).toISOString() },
    });
    const a = await boss.split.createParty({ name: "Ali" });
    const b = await boss.split.createParty({ name: "Bea" });
    const company = await testDb.company.create({ data: { name: "Client", billingModel: "PER_PROJECT" } });
    // $1,000 received, split 70% Ali / 15% Bea; Ali is paid his $700.
    const payment = await boss.accounting.createPayment({
      companyId: company.id,
      amountMinor: 100_000,
      paidAt: new Date(),
      method: "BANK",
      shares: [
        { partyId: a.id, pct: 70 },
        { partyId: b.id, pct: 15 },
      ],
    });
    await boss.split.createPayout({ partyId: a.id, amountMinor: 70_000, paidAt: new Date(), method: "BANK" });
    // Then the split is corrected to 40% Ali / 45% Bea: Ali was overpaid by $300.
    await boss.split.updatePaymentShares({
      paymentId: payment.id,
      shares: [
        { partyId: a.id, pct: 40 },
        { partyId: b.id, pct: 45 },
      ],
    });
    const party = async (id: string) => (await boss.split.parties()).find((p) => p.id === id)!;
    return { boss, a, b, party };
  }

  it("shows the debt, and each way of settling it posts the right entry", async () => {
    const { boss, a, b, party } = await setup();

    expect(await party(a.id)).toMatchObject({ balanceMinor: -30_000, owesMinor: 30_000, earnedMinor: 40_000 });
    expect(await party(b.id)).toMatchObject({ balanceMinor: 45_000, owesMinor: 0 });

    // Can't settle more than is owed, nor transfer more than Bea is owed.
    await expect(
      boss.split.createSettlement({ kind: "REPAID", fromPartyId: a.id, amountMinor: 30_001, settledAt: new Date() }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    // 1) Ali pays Bea $200 directly: the company owes Bea $200 less.
    await boss.split.createSettlement({
      kind: "TRANSFERRED",
      fromPartyId: a.id,
      toPartyId: b.id,
      amountMinor: 20_000,
      settledAt: new Date(),
    });
    expect(await party(a.id)).toMatchObject({ owesMinor: 10_000, earnedMinor: 40_000, settledMinor: 20_000 });
    expect(await party(b.id)).toMatchObject({ balanceMinor: 25_000, paidOutMinor: 20_000, earnedMinor: 45_000 });

    // 2) Ali repays $60 to the company's bank.
    const bankBefore = await creditBalance("1110");
    await boss.split.createSettlement({
      kind: "REPAID",
      fromPartyId: a.id,
      amountMinor: 6_000,
      settledAt: new Date(),
      method: "BANK",
    });
    expect(bankBefore - (await creditBalance("1110"))).toBe(6_000); // debit to bank
    expect(await party(a.id)).toMatchObject({ owesMinor: 4_000 });

    // 3) The company absorbs the last $40 as a partner cost.
    const costBefore = await creditBalance("5500");
    await boss.split.createSettlement({ kind: "WRITTEN_OFF", fromPartyId: a.id, amountMinor: 4_000, settledAt: new Date() });
    expect(costBefore - (await creditBalance("5500"))).toBe(4_000);
    expect(await party(a.id)).toMatchObject({ balanceMinor: 0, owesMinor: 0, earnedMinor: 40_000 });

    // Nothing left to settle.
    await expect(
      boss.split.createSettlement({ kind: "REPAID", fromPartyId: a.id, amountMinor: 1, settledAt: new Date() }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    // Undoing a settlement brings the debt back.
    const [last] = await boss.split.settlements();
    await boss.split.deleteSettlement(last!.id);
    expect(await party(a.id)).toMatchObject({ owesMinor: 4_000 });
  });

  it("a transfer can't exceed what the company owes the other partner", async () => {
    const { boss, a, b } = await setup();
    await boss.split.createPayout({ partyId: b.id, amountMinor: 40_000, paidAt: new Date(), method: "BANK" });
    // Bea is owed $50 now; Ali owes $300.
    await expect(
      boss.split.createSettlement({
        kind: "TRANSFERRED",
        fromPartyId: a.id,
        toPartyId: b.id,
        amountMinor: 6_000,
        settledAt: new Date(),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
