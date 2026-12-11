import { Prisma, type PrismaClient } from "@prisma/client";

import { computeLine } from "~/lib/documents/calc";
import { asNumber } from "~/lib/money";
import { nextOccurrence, occurrencesBetween, todayUtc } from "~/lib/recurrence";
import { type Tx } from "~/server/db";

import { postExpense, reverseExpenseEntry } from "./posting";

/**
 * Recurring expenses (subscriptions, rent, hosting…).
 *
 * A plan has a start date, a cycle and a price history (rates, each valid
 * from its effective date). Every billing date up to today gets exactly one
 * expense — the unique (plan, occurrence date) index makes generation safe to
 * run any number of times, from page loads and the boot/interval timer alike.
 *
 * When the price changes, add a rate from the date it changed. If expenses
 * were already generated at the old price, `applyRateToGenerated` re-posts
 * them at the new one (each correction is a reversal + new entry, so the
 * ledger keeps the history).
 */

type RateRow = { effectiveFrom: Date; amountMinor: bigint };

/** The rate in force on `date` (the earliest rate covers dates before it). */
export function rateOn(rates: RateRow[], date: Date): number | null {
  if (!rates.length) return null;
  const sorted = [...rates].sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  let current = sorted[0]!;
  for (const r of sorted) {
    if (r.effectiveFrom <= date) current = r;
    else break;
  }
  return asNumber(current.amountMinor);
}

export function expenseTax(amountMinor: number, taxEnabled: boolean, ratePct: number) {
  return computeLine(
    {
      quantity: 1,
      unitPriceMinor: amountMinor,
      discountPct: 0,
      isIncluded: false,
      taxEnabled,
      taxRatePct: ratePct,
    },
    true,
  ).taxMinor;
}

const planInclude = { rates: true } as const;
type Plan = Prisma.RecurringExpenseGetPayload<{ include: typeof planInclude }>;

async function generateForPlan(db: PrismaClient, plan: Plan, today: Date) {
  if (!plan.isActive) return 0;
  const dates = occurrencesBetween(
    plan.startDate,
    plan.cycle,
    plan.intervalCount,
    today,
    plan.endDate,
  );
  if (!dates.length) return 0;

  const existing = await db.expense.findMany({
    where: { recurringExpenseId: plan.id },
    select: { occurrenceDate: true },
  });
  const have = new Set(existing.map((e) => e.occurrenceDate?.toISOString().slice(0, 10)));
  const ratePct = Number(plan.taxRatePct);
  let created = 0;

  for (const date of dates) {
    if (have.has(date.toISOString().slice(0, 10))) continue;
    const amountMinor = rateOn(plan.rates, date);
    if (!amountMinor) continue;
    const taxMinor = expenseTax(amountMinor, plan.taxEnabled, ratePct);
    try {
      await db.$transaction(
        async (tx) => {
          const expense = await tx.expense.create({
            data: {
              recurringExpenseId: plan.id,
              occurrenceDate: date,
              companyId: plan.companyId,
              categoryAccountId: plan.categoryAccountId,
              description: plan.name,
              vendor: plan.vendor,
              amountMinor,
              taxEnabled: plan.taxEnabled,
              taxRatePct: plan.taxRatePct,
              taxMinor,
              method: plan.method,
              spentAt: date,
            },
          });
          await postExpense(tx, {
            id: expense.id,
            companyId: plan.companyId,
            categoryAccountId: plan.categoryAccountId,
            amountMinor,
            taxMinor,
            method: plan.method,
            spentAt: date,
            description: plan.name,
          });
        },
      );
      created++;
    } catch (error) {
      // Another request generated this date first — fine.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") continue;
      throw error;
    }
  }
  return created;
}

/** Creates every due, missing expense for all active plans. */
export async function generateDueRecurringExpenses(
  db: PrismaClient,
  opts: { planId?: string; timeZone?: string } = {},
): Promise<number> {
  const settings = await db.settings.findUnique({ where: { id: 1 }, select: { timezone: true } });
  const today = todayUtc(opts.timeZone ?? settings?.timezone ?? "UTC");
  const plans = await db.recurringExpense.findMany({
    where: { isActive: true, ...(opts.planId ? { id: opts.planId } : {}), startDate: { lte: today } },
    include: planInclude,
  });
  let created = 0;
  for (const plan of plans) created += await generateForPlan(db, plan, today);
  return created;
}

let lastRun = 0;
/** Throttled variant for list queries: at most once a minute per process. */
export async function generateDueRecurringExpensesThrottled(db: PrismaClient) {
  if (Date.now() - lastRun < 60_000) return 0;
  lastRun = Date.now();
  try {
    return await generateDueRecurringExpenses(db);
  } catch (error) {
    console.error("[recurring] generation failed", error);
    return 0;
  }
}

/** Next billing date after today, for display. */
export function planNextDate(plan: Pick<Plan, "startDate" | "cycle" | "intervalCount" | "endDate" | "isActive">, today: Date) {
  if (!plan.isActive) return null;
  const yesterday = new Date(today.getTime() - 86_400_000);
  return nextOccurrence(plan.startDate, plan.cycle, plan.intervalCount, yesterday, plan.endDate);
}

/**
 * Re-posts generated, non-voided expenses of a plan from `from` (inclusive)
 * up to the next rate change at the rate now in force for each date.
 * Returns how many expenses changed.
 */
export async function applyRatesToGenerated(tx: Tx, planId: string, from: Date): Promise<number> {
  const plan = await tx.recurringExpense.findUniqueOrThrow({
    where: { id: planId },
    include: planInclude,
  });
  const expenses = await tx.expense.findMany({
    where: { recurringExpenseId: planId, voidedAt: null, occurrenceDate: { gte: from } },
  });
  const ratePct = Number(plan.taxRatePct);
  let changed = 0;
  for (const e of expenses) {
    const amountMinor = rateOn(plan.rates, e.occurrenceDate ?? e.spentAt);
    if (amountMinor === null || amountMinor === asNumber(e.amountMinor)) continue;
    const taxMinor = expenseTax(amountMinor, e.taxEnabled, Number(e.taxRatePct) || ratePct);
    await reverseExpenseEntry(tx, e.id, `Price change: ${e.description}`);
    await tx.expense.update({ where: { id: e.id }, data: { amountMinor, taxMinor } });
    await postExpense(tx, {
      id: e.id,
      companyId: e.companyId,
      categoryAccountId: e.categoryAccountId,
      amountMinor,
      taxMinor,
      method: e.method,
      spentAt: e.spentAt,
      description: e.description,
    });
    changed++;
  }
  return changed;
}
