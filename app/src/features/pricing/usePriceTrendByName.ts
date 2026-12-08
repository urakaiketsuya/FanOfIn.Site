import { currentProductHistory } from "@gatcg/shared";
import { useMemo } from "react";
import { useDeckPricePrinting } from "./useDeckPricePrinting";
import { usePriceLookup } from "./usePriceLookup";
import { usePriceHistoryData } from "./usePriceHistory";

export interface PriceTrendEntry {
  /** Fractional change (0.08 = +8%) between the earliest and latest point in the trailing window. */
  pctChange: number;
  /** How many published snapshots the comparison spans – fewer than the full window near a card's first appearance. */
  points: number;
}

// priceHistory.json is appended weekly (Phase 38, docs/CALCULATIONS.md), so 4 points is roughly a
// 30-day trend without hardcoding a date cutoff the data can't actually promise.
const TREND_WINDOW_POINTS = 4;

/**
 * Recent price trend per card name, using the same "cheapest available printing" edition choice
 * as useDeckPriceByName – so a card's trend badge lines up with whichever price is shown next to
 * it. Omits a card with fewer than 2 published snapshots for that edition.
 */
export function usePriceTrendByName(enabled = true): Map<string, PriceTrendEntry> {
  const prices = usePriceLookup(enabled);
  const cheapestKeyByName = useDeckPricePrinting(prices, enabled);
  const priceHistoryData = usePriceHistoryData(enabled);

  return useMemo(() => {
    const byName = new Map<string, PriceTrendEntry>();
    if (!priceHistoryData) return byName;

    for (const [name, { key }] of cheapestKeyByName) {
      const points = currentProductHistory(priceHistoryData.history[key] ?? [], prices.get(key)?.tcgplayerProductId);
      if (!points || points.length < 2) continue;
      const latest = points[points.length - 1];
      const priorIndex = Math.max(0, points.length - 1 - TREND_WINDOW_POINTS);
      const prior = points[priorIndex];
      const latestPrice = latest.normalMarket;
      const priorPrice = prior.normalMarket;
      if (latestPrice === null || priorPrice === null || priorPrice === 0) continue;
      byName.set(name, { pctChange: (latestPrice - priorPrice) / priorPrice, points: points.length - priorIndex });
    }
    return byName;
  }, [cheapestKeyByName, prices, priceHistoryData]);
}
