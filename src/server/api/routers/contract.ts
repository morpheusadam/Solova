import { z } from "zod";

import { uuid } from "~/schemas/common";
import { contractInput } from "~/schemas/contract";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { branchMonthlyMinor } from "~/lib/billing";
import { asNumber } from "~/lib/money";

/** Null stays null (asNumber would turn it into 0). */
const maybeNumber = (value: bigint | null) => (value == null ? null : Number(value));

export const contractRouter = createTRPCRouter({
  listByCompany: protectedProcedure.input(uuid).query(async ({ ctx, input }) => {
    const contracts = await ctx.db.contract.findMany({
      where: { companyId: input },
      orderBy: [{ status: "asc" }, { startDate: "desc" }],
    });
    return contracts.map((c) => ({
      ...c,
      valueMinor: asNumber(c.valueMinor),
      monthlyAmountMinor: asNumber(c.monthlyAmountMinor),
      pricePerBranchMinor: maybeNumber(c.pricePerBranchMinor),
    }));
  }),

  /** With per-branch pricing the monthly amount is always price × branches. */
  create: protectedProcedure.input(contractInput).mutation(({ ctx, input }) =>
    ctx.db.contract.create({
      data: {
        ...input,
        monthlyAmountMinor:
          branchMonthlyMinor(input.pricePerBranchMinor, input.branchCount) ??
          input.monthlyAmountMinor,
      },
    }),
  ),

  update: protectedProcedure
    .input(z.object({ id: uuid, data: contractInput.partial() }))
    .mutation(async ({ ctx, input }) => {
      const existing = await ctx.db.contract.findUniqueOrThrow({ where: { id: input.id } });
      const price =
        input.data.pricePerBranchMinor !== undefined
          ? input.data.pricePerBranchMinor
          : existing.pricePerBranchMinor;
      const branches =
        input.data.branchCount !== undefined ? input.data.branchCount : existing.branchCount;
      const perBranch = branchMonthlyMinor(price, branches);
      return ctx.db.contract.update({
        where: { id: input.id },
        data: {
          ...input.data,
          ...(perBranch != null ? { monthlyAmountMinor: perBranch } : {}),
        },
      });
    }),

  delete: protectedProcedure.input(uuid).mutation(async ({ ctx, input }) => {
    await ctx.db.contract.delete({ where: { id: input } });
    return { ok: true };
  }),
});
