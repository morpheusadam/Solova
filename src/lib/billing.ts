/**
 * Per-branch pricing: a monthly price per branch (location) times the number
 * of branches, e.g. 20 branches × $75 = $1,500 a month.
 */
export function branchMonthlyMinor(
  pricePerBranchMinor: bigint | number | null | undefined,
  branchCount: number | null | undefined,
): number | null {
  if (pricePerBranchMinor == null || branchCount == null) return null;
  return Number(pricePerBranchMinor) * branchCount;
}

/** "20 branches", "1 branch". */
export function branchesLabel(count: number): string {
  return `${count} ${count === 1 ? "branch" : "branches"}`;
}
