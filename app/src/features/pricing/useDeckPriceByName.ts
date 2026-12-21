import { useDeckPricePrinting } from "./useDeckPricePrinting";
import { useMemo } from "react";
import { usePriceLookupState } from "./usePriceLookup";

/**
 * Cheapest available market price per card name, across every printing – a decklist entry is
 * just a card name with no specific edition, so the cheapest printing is the realistic "what
 * would it cost to acquire this card" figure for a deck price estimate.
 */
export function useDeckPriceByNameState(enabled = true) {
  const state = usePriceLookupState(enabled);
  const printings = useDeckPricePrinting(state.prices, enabled);
  const priceByName = useMemo(() => new Map(
    Array.from(printings, ([name, { market }]) => [name, market]),
  ), [printings]);
  return { ...state, priceByName };
}

export function useDeckPriceByName(enabled = true): Map<string, number> {
  return useDeckPriceByNameState(enabled).priceByName;
}
