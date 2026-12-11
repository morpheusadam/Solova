import { type BillingCycle, type DocLine, type DocSection } from "./types";

/**
 * Money maths for document lines. Everything is integer minor units and every
 * rounding happens per line, so a printed line always adds up to the printed
 * total.
 *
 *  gross    = quantity × unit price
 *  discount = gross × discount%
 *  net      = gross − discount          (the line amount)
 *  tax      = net × KDV%                (when KDV is on for the document and the line)
 *
 * Per-branch lines are multiplied by the document's branch count. With no
 * count given they are priced for one branch and the totals keep the
 * per-branch part apart, so it can print as "… + 100 / branch".
 *
 * Only STANDARD sections add up to the document total. RECURRING sections are
 * shown with their cycle but not totalled, and OPTIONAL sections are extras
 * the client may pick — both are summarised separately.
 */

export interface LineAmounts {
  grossMinor: number;
  discountMinor: number;
  netMinor: number;
  taxMinor: number;
  totalMinor: number;
}

const ZERO: LineAmounts = {
  grossMinor: 0,
  discountMinor: 0,
  netMinor: 0,
  taxMinor: 0,
  totalMinor: 0,
};

export function lineIsTaxed(line: Pick<DocLine, "taxEnabled" | "taxRatePct" | "isIncluded">, docTaxEnabled: boolean) {
  return docTaxEnabled && line.taxEnabled && !line.isIncluded && line.taxRatePct > 0;
}

/** How many times a line's price is charged for the branches. */
export function branchMultiplier(line: Pick<DocLine, "perBranch">, branchCount?: number | null) {
  if (!line.perBranch) return 1;
  return branchCount && branchCount > 0 ? branchCount : 1;
}

export function computeLine(
  line: Pick<
    DocLine,
    "quantity" | "unitPriceMinor" | "discountPct" | "isIncluded" | "taxEnabled" | "taxRatePct" | "perBranch"
  >,
  docTaxEnabled: boolean,
  branchCount?: number | null,
): LineAmounts {
  if (line.isIncluded) return ZERO;
  const quantity =
    (Number.isFinite(line.quantity) ? line.quantity : 0) * branchMultiplier(line, branchCount);
  const unit = Number.isFinite(line.unitPriceMinor) ? line.unitPriceMinor : 0;
  const pct = Math.min(Math.max(line.discountPct || 0, 0), 100);
  const grossMinor = Math.round(quantity * unit);
  const discountMinor = Math.round((grossMinor * pct) / 100);
  const netMinor = grossMinor - discountMinor;
  const taxMinor = lineIsTaxed(line, docTaxEnabled)
    ? Math.round((netMinor * line.taxRatePct) / 100)
    : 0;
  return { grossMinor, discountMinor, netMinor, taxMinor, totalMinor: netMinor + taxMinor };
}

export interface TaxBucket {
  ratePct: number;
  baseMinor: number;
  taxMinor: number;
}

export interface RecurringBucket {
  cycle: BillingCycle;
  intervalCount: number;
  /** Per-branch charges while the branch count is not given. */
  perBranch: boolean;
  netMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export interface DocTotals {
  /** STANDARD sections only. */
  grossMinor: number;
  discountMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  taxes: TaxBucket[];
  /** RECURRING-section charges grouped by cycle. */
  recurring: RecurringBucket[];
  /** Sum of OPTIONAL-section lines (informational). */
  optionalMinor: number;
  /** Some line is per-branch and no branch count was given. */
  branchesOpen: boolean;
  /** With branchesOpen: the STANDARD totals split into fixed and per-branch parts. */
  fixedTotalMinor: number;
  perBranchTotalMinor: number;
}

export function computeTotals(
  sections: DocSection[],
  docTaxEnabled: boolean,
  branchCount?: number | null,
): DocTotals {
  const open = !(branchCount && branchCount > 0);
  const totals: DocTotals = {
    grossMinor: 0,
    discountMinor: 0,
    subtotalMinor: 0,
    taxMinor: 0,
    totalMinor: 0,
    taxes: [],
    recurring: [],
    optionalMinor: 0,
    branchesOpen: false,
    fixedTotalMinor: 0,
    perBranchTotalMinor: 0,
  };
  const taxes = new Map<number, TaxBucket>();
  const recurring = new Map<string, RecurringBucket>();

  for (const section of sections) {
    for (const line of section.lines) {
      const a = computeLine(line, docTaxEnabled, branchCount);
      const openBranch = open && Boolean(line.perBranch) && !line.isIncluded;
      if (openBranch && section.kind !== "OPTIONAL") totals.branchesOpen = true;
      if (section.kind === "STANDARD") {
        if (openBranch) totals.perBranchTotalMinor += a.totalMinor;
        else totals.fixedTotalMinor += a.totalMinor;
        totals.grossMinor += a.grossMinor;
        totals.discountMinor += a.discountMinor;
        totals.subtotalMinor += a.netMinor;
        totals.taxMinor += a.taxMinor;
        if (a.taxMinor > 0 || lineIsTaxed(line, docTaxEnabled)) {
          const bucket = taxes.get(line.taxRatePct) ?? {
            ratePct: line.taxRatePct,
            baseMinor: 0,
            taxMinor: 0,
          };
          bucket.baseMinor += a.netMinor;
          bucket.taxMinor += a.taxMinor;
          taxes.set(line.taxRatePct, bucket);
        }
      } else if (section.kind === "RECURRING") {
        const key = `${line.cycle}:${line.cycle === "EVERY_N_MONTHS" ? line.intervalCount : 1}:${openBranch}`;
        const bucket = recurring.get(key) ?? {
          cycle: line.cycle,
          intervalCount: line.cycle === "EVERY_N_MONTHS" ? line.intervalCount : 1,
          perBranch: openBranch,
          netMinor: 0,
          taxMinor: 0,
          totalMinor: 0,
        };
        bucket.netMinor += a.netMinor;
        bucket.taxMinor += a.taxMinor;
        bucket.totalMinor += a.totalMinor;
        recurring.set(key, bucket);
      } else {
        totals.optionalMinor += a.netMinor;
      }
    }
  }

  totals.totalMinor = totals.subtotalMinor + totals.taxMinor;
  totals.taxes = [...taxes.values()].sort((a, b) => b.ratePct - a.ratePct);
  totals.recurring = [...recurring.values()];
  return totals;
}
