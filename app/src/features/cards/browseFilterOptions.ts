import { searchSetFamily, searchSetFilterPrefix, type Card } from "@gatcg/shared";
import { PREVIEW_SET, previewCardSet } from "../../lib/previewCards";
import { rarityOptions } from "./rarities";

/** Build the filter sheet's edition lists together, only when the sheet is open. */
export function browseFilterOptions(cards: Card[]) {
  const artists = new Set<string>();
  const printings = new Map<string, string>();
  const sets = new Map<string, { name: string; releaseDate: string }>();
  for (const card of cards) {
    for (const { illustrator, set } of card.editions) {
      if (illustrator) artists.add(illustrator);
      printings.set(set.prefix, set.name);
      const family = searchSetFamily(set);
      if (!sets.has(family.prefix)) sets.set(family.prefix, { name: family.name, releaseDate: set.release_date });
      const product = searchSetFilterPrefix(set.prefix);
      if (!sets.has(product)) sets.set(product, { name: set.name, releaseDate: set.release_date });
    }
  }
  if (cards.some(card => previewCardSet(card))) {
    sets.set(PREVIEW_SET.prefix, { name: PREVIEW_SET.name, releaseDate: "9999" });
  }
  return {
    artists: [...artists].sort(),
    printings: [...printings].map(([value, text]) => ({ value, text })),
    sets: [...sets].sort((a, b) => b[1].releaseDate.localeCompare(a[1].releaseDate))
      .map(([value, set]) => ({ value, text: `${set.name} (${value})` })),
    rarities: rarityOptions(cards),
  };
}
