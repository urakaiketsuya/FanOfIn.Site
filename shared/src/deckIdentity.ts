/** Group levels by the canonical name, excluding Spirit companions. */
export function championLine(card: { name: string; types: string[]; subtypes: string[] }): string | null {
  if (!card.types.includes("CHAMPION") || card.subtypes.includes("SPIRIT")) return null;
  return card.name.split(",")[0].trim();
}

export function deckElements(counts: Map<string, number>): string[] {
  return [...counts].filter(([element]) => element !== "NORM")
    .sort((a, b) => b[1] - a[1]).slice(0, 2).map(([element]) => element);
}
