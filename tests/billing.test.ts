import argon2 from "argon2";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { appRouter } from "~/server/api/root";
import { createCallerFactory } from "~/server/api/trpc";

import { testDb, truncateAll } from "./helpers";

vi.mock("~/server/auth", () => ({ auth: async () => null, getCurrentUser: async () => null }));

const createCaller = createCallerFactory(appRouter);

async function admin() {
  const user = await testDb.user.create({
    data: {
      email: "owner",
      displayName: "Owner",
      role: "ADMIN",
      passwordHash: await argon2.hash("not-used-123"),
    },
  });
  return createCaller({
    db: testDb,
    headers: new Headers(),
    session: { user: { id: user.id }, expires: new Date(Date.now() + 3600_000).toISOString() },
  });
}

describe("per-branch billing", () => {
  beforeEach(truncateAll);
  afterAll(() => testDb.$disconnect());

  it("a per-branch company expects price × branches a month", async () => {
    const api = await admin();
    const company = await api.company.create({
      name: "Yasemin Kahve",
      billingModel: "PER_BRANCH",
      defaultRateMinor: 7500, // $75 per branch
      branchCount: 20,
    });
    const { perCompany } = await api.dashboard.income();
    expect(perCompany.find((c) => c.id === company.id)?.expectedMonthlyMinor).toBe(150_000);
  });

  it("a per-branch contract keeps its monthly amount equal to price × branches", async () => {
    const api = await admin();
    const company = await api.company.create({ name: "Chain Co", billingModel: "PER_PROJECT" });

    const contract = await api.contract.create({
      companyId: company.id,
      title: "POS support",
      status: "ACTIVE",
      billingPeriod: "MONTHLY",
      pricePerBranchMinor: 7500,
      branchCount: 20,
      monthlyAmountMinor: 1, // ignored: the per-branch total wins
    });
    expect(Number(contract.monthlyAmountMinor)).toBe(150_000);

    // Opening 4 more branches updates the monthly amount.
    const grown = await api.contract.update({ id: contract.id, data: { branchCount: 24 } });
    expect(Number(grown.monthlyAmountMinor)).toBe(180_000);

    // The active contract is what the dashboard expects from this company.
    const { perCompany } = await api.dashboard.income();
    expect(perCompany.find((c) => c.id === company.id)?.expectedMonthlyMinor).toBe(180_000);

    // Switching back to a fixed amount leaves the amount as entered.
    const fixed = await api.contract.update({
      id: contract.id,
      data: { pricePerBranchMinor: null, branchCount: null, monthlyAmountMinor: 99_900 },
    });
    expect(Number(fixed.monthlyAmountMinor)).toBe(99_900);
  });
});
