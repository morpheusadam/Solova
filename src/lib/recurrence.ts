import { type BillingCycle } from "~/lib/documents/types";

/**
 * Billing-date arithmetic for recurring plans. All dates are UTC midnight
 * (they come from @db.Date columns). Monthly steps keep the start day and
 * clamp to the month's last day (31 Jan → 28 Feb → 31 Mar), always measured
 * from the start date so the day never drifts.
 */

export const RECURRING_CYCLES = [
  "WEEKLY",
  "MONTHLY",
  "QUARTERLY",
  "SEMI_ANNUAL",
  "YEARLY",
  "EVERY_N_MONTHS",
] as const satisfies readonly BillingCycle[];
export type RecurringCycle = (typeof RECURRING_CYCLES)[number];

/** Months per step, or null for week/day based cycles. */
export function cycleMonths(cycle: BillingCycle, intervalCount = 1): number | null {
  switch (cycle) {
    case "MONTHLY":
      return 1;
    case "QUARTERLY":
      return 3;
    case "SEMI_ANNUAL":
      return 6;
    case "YEARLY":
      return 12;
    case "EVERY_N_MONTHS":
      return Math.max(1, intervalCount);
    default:
      return null;
  }
}

function addMonthsClamped(start: Date, months: number): Date {
  const y = start.getUTCFullYear();
  const m = start.getUTCMonth() + months;
  const day = start.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, lastDay)));
}

/** The n-th billing date (n = 0 is the start date). */
export function occurrenceAt(
  start: Date,
  cycle: BillingCycle,
  intervalCount: number,
  n: number,
): Date {
  const months = cycleMonths(cycle, intervalCount);
  if (months !== null) return addMonthsClamped(start, months * n);
  const days = cycle === "WEEKLY" ? 7 : cycle === "DAILY" ? 1 : 0;
  if (days === 0) return start; // one-time / on-demand: a single date
  return new Date(start.getTime() + days * n * 86_400_000);
}

/**
 * Billing dates from `start` up to and including `until` (and not after
 * `end`). Capped so a mistyped start date can't generate thousands of rows.
 */
export function occurrencesBetween(
  start: Date,
  cycle: BillingCycle,
  intervalCount: number,
  until: Date,
  end?: Date | null,
  max = 400,
): Date[] {
  const dates: Date[] = [];
  const limit = end && end < until ? end : until;
  if (cycle === "ONE_TIME" || cycle === "ON_DEMAND") {
    return start <= limit ? [start] : [];
  }
  for (let n = 0; n < max; n++) {
    const d = occurrenceAt(start, cycle, intervalCount, n);
    if (d > limit) break;
    dates.push(d);
  }
  return dates;
}

/** Next billing date strictly after `after`, or null when the plan has ended. */
export function nextOccurrence(
  start: Date,
  cycle: BillingCycle,
  intervalCount: number,
  after: Date,
  end?: Date | null,
): Date | null {
  if (cycle === "ONE_TIME" || cycle === "ON_DEMAND") {
    return start > after && (!end || start <= end) ? start : null;
  }
  for (let n = 0; n < 2000; n++) {
    const d = occurrenceAt(start, cycle, intervalCount, n);
    if (end && d > end) return null;
    if (d > after) return d;
  }
  return null;
}

/** Today as a UTC-midnight date in the given IANA time zone. */
export function todayUtc(timeZone = "UTC"): Date {
  let iso: string;
  try {
    iso = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    iso = new Date().toISOString().slice(0, 10);
  }
  return new Date(`${iso}T00:00:00Z`);
}
