/** Input is already on the 0–100 scale. Keep absolute changes distinct from relative growth. */
export function signedPercent(value: number, digits = 1): string {
  const magnitude = Math.abs(value).toFixed(digits);
  if (Number(magnitude) === 0) return magnitude + "%";
  return (value > 0 ? "+" : "−") + magnitude + "%";
}
