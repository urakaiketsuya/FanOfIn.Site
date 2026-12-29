/**
 * Number of ways to draw k of n cards. Impossible draws contribute zero.
 * Keep the historical factor order where changing it would alter floating-point
 * weights in damage distributions (descending) or synergy forecasts (full).
 */
export function binomialCoefficient(n: number, k: number, order: "symmetric" | "descending" | "full" = "symmetric"): number {
  if (k < 0 || k > n) return 0;
  const count = order === "full" ? k : Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= count; i++) {
    const factor = order === "descending" ? n - i + 1 : n - count + i;
    result = (result * factor) / i;
  }
  return result;
}
