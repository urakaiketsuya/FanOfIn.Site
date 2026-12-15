import { priceKey, tcgcsvPriceKey, type CardPriceEntry } from "@gatcg/shared";
import { rarityLabel } from "../cards/rarities";
import type { BinderPage, Pocket } from "./collectionBinderLayout";
import { shoppingBatches, shoppingLines } from "./collectionShopping";

export function missingPrintings(pages: BinderPage[], indices: number[]) {
  return indices.flatMap(index => pages[index].rows.filter(row => !row.owned));
}

export function binderBatches(rows: Pocket[]) {
  return shoppingBatches(shoppingLines(Object.fromEntries(rows.map(row =>
    [row.id, { name: row.card.name, quantity: 1 }]))));
}

export function binderList(rows: Pocket[]) {
  return rows.map(({card, edition, finishText}) =>
    `1 × ${card.name} · ${edition.set.prefix} #${edition.collector_number} · ${rarityLabel(edition.rarity)}${finishText ? " · " + finishText : ""} · ${edition.uuid}`
  ).join("\n");
}

// Market prices are keyed by number, which may be shared by several printings.
export function binderProduct({ card, edition }: Pocket, prices: ReadonlyMap<string, CardPriceEntry>, numberCount: number) {
  if (numberCount !== 1) return;
  for (const key of [priceKey, tcgcsvPriceKey]) {
    const item = prices.get(key(edition.set.prefix, edition.collector_number));
    if (item?.cardName === card.name && item.tcgplayerUrl?.startsWith("https://www.tcgplayer.com/")) return item.tcgplayerUrl;
  }
}
