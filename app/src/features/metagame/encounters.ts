// Each round independently samples the filtered public field.
export function encounters(sharePercent: number, rounds: number) {
  const probability = sharePercent / 100;
  return {
    expected: rounds * probability,
    atLeastOnce: 100 * (1 - (1 - probability) ** rounds),
  };
}
