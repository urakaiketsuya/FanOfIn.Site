import type { OmnidexDecklist } from "./omnidex-types.js";
import { signatureWeights } from "./signature-weights.js";

/** Distinct main cards in preview order for both published and tournament decks. */
export function rankSignatureCards(deck: OmnidexDecklist, champion: string | null, format: string) {
  const weights = format === "STANDARD" && champion ? signatureWeights[champion.split(",")[0].trim()] : undefined;
  const quantities = new Map<string, number>();
  for (const { card, quantity } of deck.main) {
    if (quantity > 0) quantities.set(card, (quantities.get(card) ?? 0) + quantity);
  }
  // Each percentage point of excess inclusion adds 1% to the copy count.
  // Stable sorting preserves the owner's deck order on ties.
  const score = (name: string) => {
    const bonus = weights && Object.hasOwn(weights, name) ? weights[name] : 0;
    return quantities.get(name)! * (100 + bonus);
  };
  return [...quantities.keys()].sort((a, b) => score(b) - score(a))
    .map(name => ({ name, quantity: quantities.get(name)! }));
}
