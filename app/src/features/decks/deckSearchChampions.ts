import { deckSearchChampion, secretDeckChampion, type PublicDeckSummary } from "@gatcg/shared";

export function championSearchOptions(names: (string | null | undefined)[]) {
  const options = new Map<string, string>();
  for (const name of names) {
    const key = deckSearchChampion(name);
    if (!key || !name) continue;
    const label = name.split(",")[0].trim().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
    const current = options.get(key);
    if (!current || label.localeCompare(current, "en", { caseFirst: "upper" }) < 0) options.set(key, label);
  }
  return [...options.values()].sort((a, b) => a.localeCompare(b));
}

export function sharedSearchSecretChampion(deck: Pick<PublicDeckSummary, "secretChampion" | "cardNames">) {
  if (deck.secretChampion) return deck.secretChampion;
  // Older summaries carry only the combined Main and Material card names.
  // The Secret Champion source cards are Main cards; Diao Chan lineage is Material.
  const cards = (deck.cardNames ?? []).map(card => ({ card, quantity: 1 }));
  return secretDeckChampion({ main: cards, material: cards });
}
