import { TRPCError } from "@trpc/server";
import argon2 from "argon2";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { appRouter } from "~/server/api/root";
import { createCallerFactory } from "~/server/api/trpc";
import { ensureDefaultChartOfAccounts } from "~/server/services/accounting/chart-of-accounts";

import { testDb, truncateAll } from "./helpers";

vi.mock("~/server/auth", () => ({ auth: async () => null, getCurrentUser: async () => null }));

const createCaller = createCallerFactory(appRouter);
const as = (userId: string) =>
  createCaller({
    db: testDb,
    headers: new Headers(),
    session: { user: { id: userId }, expires: new Date(Date.now() + 3600_000).toISOString() },
  });
const person = async (email: string, role: "ADMIN" | "MEMBER" = "MEMBER") =>
  testDb.user.create({
    data: { email, displayName: email, role, passwordHash: await argon2.hash("not-used-123") },
  });
const expectCode = (p: Promise<unknown>, code: TRPCError["code"]) => expect(p).rejects.toMatchObject({ code });

describe("partner earnings are private", () => {
  beforeEach(async () => {
    await truncateAll();
    await ensureDefaultChartOfAccounts(testDb);
    await testDb.settings.create({ data: { id: 1, timezone: "UTC", baseCurrency: "USD" } });
  });
  afterAll(() => testDb.$disconnect());

  it("each partner sees only their own shares; members can't list anyone's", async () => {
    const admin = await person("owner", "ADMIN");
    const ali = await person("ali");
    const bea = await person("bea");
    const outsider = await person("cem");
    const boss = as(admin.id);

    const a = await boss.split.createParty({ name: "Ali", userId: ali.id });
    const b = await boss.split.createParty({ name: "Bea", userId: bea.id });
    await boss.split.saveTemplate({
      name: "70/15",
      isDefault: true,
      shares: [
        { partyId: a.id, pct: 70 },
        { partyId: b.id, pct: 15 },
      ],
    });
    const company = await testDb.company.create({ data: { name: "Client", billingModel: "PER_PROJECT" } });
    await boss.accounting.createPayment({
      companyId: company.id,
      amountMinor: 100_000,
      paidAt: new Date(),
      method: "BANK",
    });

    const aliView = await as(ali.id).split.mine();
    expect(aliView?.name).toBe("Ali");
    expect(aliView?.balanceMinor).toBe(70_000);
    expect(aliView?.shares.map((s) => s.amountMinor)).toEqual([70_000]);

    const beaView = await as(bea.id).split.mine();
    expect(beaView?.balanceMinor).toBe(15_000);

    expect(await as(outsider.id).split.mine()).toBeNull();

    // Members can't read the partner list, balances, payouts or other partners' shares.
    await expectCode(as(ali.id).split.parties(), "FORBIDDEN");
    await expectCode(as(ali.id).split.shares({ partyId: b.id }), "FORBIDDEN");
    await expectCode(as(ali.id).split.overview({ from: new Date(0), to: new Date() }), "FORBIDDEN");
    const payments = await as(outsider.id).accounting.payments();
    expect(payments[0]!.shares).toEqual([]);
    expect(payments[0]!.companyMinor).toBeNull();

    // The ledger shows each partner's balance, so it is admin-only too.
    await expectCode(as(ali.id).accounting.journal(), "FORBIDDEN");
    await expectCode(as(ali.id).accounting.accounts(), "FORBIDDEN");
    expect((await boss.accounting.journal()).entries.length).toBeGreaterThan(0);
    const options = await as(ali.id).accounting.accountOptions();
    expect(options.some((o) => o.code.startsWith("23"))).toBe(false);
    expect(options.some((o) => o.code === "5100")).toBe(true);

    // Members see one "owed to partners" line; admins see each partner.
    const memberSheet = await as(outsider.id).accounting.balanceSheet({ asOf: new Date() });
    const owed = memberSheet.liabilities.filter((l) => l.code === "23xx" || l.code.startsWith("23"));
    expect(owed).toEqual([expect.objectContaining({ code: "23xx", balanceMinor: 85_000 })]);
    const adminSheet = await boss.accounting.balanceSheet({ asOf: new Date() });
    expect(adminSheet.liabilities.filter((l) => l.code.startsWith("23")).map((l) => l.balanceMinor).sort()).toEqual([15_000, 70_000]);
  });

  it("withholds tax from a payout: 40 at 25% → 30 to the partner, 10 to taxes", async () => {
    const admin = await person("owner", "ADMIN");
    const ali = await person("ali");
    const boss = as(admin.id);
    const a = await boss.split.createParty({ name: "Ali", userId: ali.id });
    await boss.split.saveTemplate({ name: "All Ali", isDefault: true, shares: [{ partyId: a.id, pct: 100 }] });
    const company = await testDb.company.create({ data: { name: "Client", billingModel: "PER_PROJECT" } });
    await boss.accounting.createPayment({ companyId: company.id, amountMinor: 10_000, paidAt: new Date(), method: "BANK" });

    const r = await boss.split.createPayout({
      partyId: a.id,
      amountMinor: 4_000,
      paidAt: new Date(),
      method: "BANK",
      taxRatePct: 25,
    });
    expect(r).toMatchObject({ taxMinor: 1_000, netMinor: 3_000 });

    const balanceOf = async (code: string) => {
      const acct = await testDb.account.findUniqueOrThrow({ where: { code } });
      const lines = await testDb.journalLine.findMany({ where: { accountId: acct.id } });
      return lines.reduce((s, l) => s + Number(l.creditMinor) - Number(l.debitMinor), 0);
    };
    expect(await balanceOf("2210")).toBe(1_000); // owed to the tax office
    expect(await balanceOf("1110")).toBe(-(10_000 - 3_000)); // bank: +10,000 in, −3,000 out (credit-positive here)
    const mine = await as(ali.id).split.mine();
    expect(mine?.balanceMinor).toBe(6_000); // 10,000 earned − 4,000 paid out (gross)
    expect(mine?.payouts[0]).toMatchObject({ amountMinor: 4_000, taxMinor: 1_000, netMinor: 3_000, taxRatePct: 25 });
  });
});
