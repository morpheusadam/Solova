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

export function computeLine(
  line: Pick<
    DocLine,
    "quantity" | "unitPriceMinor" | "discountPct" | "isIncluded" | "taxEnabled" | "taxRatePct"
  >,
  docTaxEnabled: boolean,
): LineAmounts {
  if (line.isIncluded) return ZERO;
  const quantity = Number.isFinite(line.quantity) ? line.quantity : 0;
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
}

export function computeTotals(sections: DocSection[], docTaxEnabled: boolean): DocTotals {
  const totals: DocTotals = {
    grossMinor: 0,
    discountMinor: 0,
    subtotalMinor: 0,
    taxMinor: 0,
    totalMinor: 0,
    taxes: [],
    recurring: [],
    optionalMinor: 0,
  };
  const taxes = new Map<number, TaxBucket>();
  const recurring = new Map<string, RecurringBucket>();

  for (const section of sections) {
    for (const line of section.lines) {
      const a = computeLine(line, docTaxEnabled);
      if (section.kind === "STANDARD") {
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
        const key = `${line.cycle}:${line.cycle === "EVERY_N_MONTHS" ? line.intervalCount : 1}`;
        const bucket = recurring.get(key) ?? {
          cycle: line.cycle,
          intervalCount: line.cycle === "EVERY_N_MONTHS" ? line.intervalCount : 1,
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
