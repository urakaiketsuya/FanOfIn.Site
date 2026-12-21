import { estimatedFinishPrice, priceKey, tcgcsvPriceKey } from "@gatcg/shared";
import { useMemo } from "react";
import { useCardCatalog } from "../cards/useCardCatalog";
import type { PriceRow } from "../../lib/db";

/** Resolve canonical card names through their printings and choose the cheapest normal quote. */
export function useDeckPricePrinting(prices: ReadonlyMap<string, PriceRow>, enabled: boolean) {
  const catalog = useCardCatalog(enabled);
  return useMemo(() => {
    const result = new Map<string, { key: string; market: number }>();
    if (!enabled) return result;
    for (const card of catalog) {
      for (const edition of card.editions) {
        let key = priceKey(edition.set.prefix, edition.collector_number);
        let market = estimatedFinishPrice(prices.get(key), "normal");
        if (market === null) {
          key = tcgcsvPriceKey(edition.set.prefix, edition.collector_number);
          const row = prices.get(key);
          if (row && (row.cardName === card.name || row.cardName.startsWith(`${card.name} (`))) {
            market = estimatedFinishPrice(row, "normal");
          }
        }
        if (market !== null && market < (result.get(card.name)?.market ?? Infinity)) {
          result.set(card.name, { key, market });
        }
      }
    }
    return result;
  }, [catalog, enabled, prices]);
}
