import { secretDeckChampion, SECRET_CHAMPIONS, type Card, type OmnidexDecklistEntry, type OmnidexDecklistMetadata } from "@gatcg/shared";

export interface ResultChampion {
  name: string;
  card?: Card;
}

export function resultChampions(
  decks: OmnidexDecklistEntry[],
  metadata: OmnidexDecklistMetadata[],
  catalog: readonly Card[],
) {
  const cards = new Map(catalog.map(card => [card.name.trim().toLowerCase(), card]));
  const byPlayer = new Map<number, ResultChampion[]>();
  for (const { player, champions } of metadata) {
    const names = new Set((champions?.named ?? []).map(item => item.name?.trim()).filter(Boolean));
    if (names.size) byPlayer.set(player, Array.from(names, name => ({ name })));
  }

  for (const { player, decklist, visible } of decks) {
    if (visible === false) continue;
    const secret = secretDeckChampion(decklist);
    if (secret) {
      byPlayer.set(player, [{ name: secret, card: cards.get(SECRET_CHAMPIONS[secret].toLowerCase()) }]);
      continue;
    }
    const material = decklist.material.filter(line => line.quantity > 0)
      .map(line => cards.get(line.card.trim().toLowerCase()));
    // A missing card could be the final level. Keep the public summary until the catalog resolves.
    if (material.includes(undefined)) continue;
    const champions = material.filter((card): card is Card =>
      !!card && card.types.includes("CHAMPION") && !card.subtypes.includes("SPIRIT"));
    const level = Math.max(...champions.map(card => card.level ?? 0));
    const top = new Map<string, ResultChampion>();
    for (const card of champions) {
      if ((card.level ?? 0) !== level) continue;
      const name = card.name.split(",")[0].trim();
      top.set(name, { name, card });
    }
    if (top.size) byPlayer.set(player, [...top.values()]);
  }
  return byPlayer;
}
