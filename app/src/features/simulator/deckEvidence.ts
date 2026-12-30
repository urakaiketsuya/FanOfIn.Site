import type { Card, OmnidexDecklist, SimulatorSummary } from "@gatcg/shared";
import type { cardMeasures } from "./results";

export type DeckCards = Pick<OmnidexDecklist, "main" | "material">;
export type Measure = keyof typeof cardMeasures;

export function clarentDeckEvidence(deck: DeckCards, catalog: ReadonlyMap<string, Card>,
  stats: SimulatorSummary["cardStats"], measure: Measure) {
  const byId = new Map(stats.filter(row => row.games >= 5).map(row => [row.cardId, row]));
  const copies = new Map<string, number>();
  for (const line of [...deck.main, ...deck.material]) {
    if (line.quantity > 0) copies.set(line.card, (copies.get(line.card) ?? 0) + line.quantity);
  }
  const rows = [...copies].flatMap(([name, quantity]) => {
    const card = catalog.get(name);
    if (!card) return [];
    const evidence = byId.get(card.uuid) ?? byId.get(card.slug);
    return evidence ? [{ name, quantity, card, evidence }] : [];
  }).sort((a, b) => b.evidence[measure] - a.evidence[measure] ||
    b.evidence.games - a.evidence.games || a.name.localeCompare(b.name));
  return { distinct: copies.size, rows };
}
