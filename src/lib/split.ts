/**
 * Revenue splits: a received payment, net of the KDV in it, is shared out by
 * percentage to partners; the company keeps whatever is left. Integer minor
 * units throughout — the company's share absorbs rounding, so the parts
 * always add up to the base exactly.
 */

export interface ShareInput {
  partyId: string;
  pct: number;
}

export interface SplitResult {
  baseMinor: number;
  parties: { partyId: string; pct: number; amountMinor: number }[];
  companyPct: number;
  companyMinor: number;
}

/** The part of a payment that is revenue (KDV collected for the state is not shared). */
export function splitBase(
  amountMinor: number,
  invoice?: { totalMinor: number; taxMinor: number } | null,
): number {
  if (!invoice || invoice.taxMinor <= 0 || invoice.totalMinor <= 0) return amountMinor;
  const tax = Math.round((amountMinor * invoice.taxMinor) / invoice.totalMinor);
  return Math.max(amountMinor - tax, 0);
}

/** Tax withheld from a payout: gross 40 at 25% → 10 tax, 30 to the partner. */
export function payoutTax(grossMinor: number, ratePct: number | null | undefined) {
  if (!ratePct || ratePct <= 0) return 0;
  return Math.round((grossMinor * Math.min(ratePct, 100)) / 100);
}

export function sharesTotalPct(shares: ShareInput[]) {
  return Math.round(shares.reduce((s, x) => s + (Number.isFinite(x.pct) ? x.pct : 0), 0) * 1000) / 1000;
}

export function computeSplit(baseMinor: number, shares: ShareInput[]): SplitResult {
  const valid = shares.filter((s) => s.pct > 0);
  const parties = valid.map((s) => ({
    partyId: s.partyId,
    pct: s.pct,
    amountMinor: Math.floor((baseMinor * s.pct) / 100),
  }));
  let given = parties.reduce((s, p) => s + p.amountMinor, 0);
  const totalPct = sharesTotalPct(valid);
  // Shares adding up to 100% leave nothing to the company: hand out the
  // rounding remainder to the partners instead, one unit each.
  if (totalPct >= 100) {
    for (let i = 0; given < baseMinor && parties.length; i = (i + 1) % parties.length) {
      parties[i]!.amountMinor++;
      given++;
    }
  }
  return {
    baseMinor,
    parties,
    companyPct: Math.max(0, Math.round((100 - totalPct) * 1000) / 1000),
    companyMinor: baseMinor - given,
  };
}
