/** Published pricing data shape (data/prices.json), produced by the pipeline, consumed by the app. */

export interface PriceQuote {
  low: number | null;
  mid: number | null;
  high: number | null;
  market: number | null;
  communitySale?: { source: "cruxsight"; date: string };
}

export type MerlinMarketplaceQuote =
  | { amount: number; kind: "average"; count: number }
  | { amount: number; kind: "lastSale"; date: string };

export interface CardPriceEntry {
  cardName: string;
  tcgplayerProductId?: number;
  tcgplayerUrl?: string;
  normal: PriceQuote | null;
  foil: PriceQuote | null;
  merlinMarketplace?: Partial<Record<"normal" | "foil", MerlinMarketplaceQuote>>;
}

export function estimatedFinishPrice(entry: CardPriceEntry | undefined, finish: "normal" | "foil"): number | null {
  return entry?.[finish]?.market ?? entry?.merlinMarketplace?.[finish]?.amount ?? null;
}

export interface PriceData {
  generatedAt: string;
  /** Keyed by `priceKey(setPrefix, collectorNumber)`. */
  prices: Record<string, CardPriceEntry>;
}

/** Join key between a Grand Archive edition (set.prefix + collector_number) and a TCGCSV product (group.abbreviation + extendedData "Number"). */
export function priceKey(setPrefix: string, collectorNumber: string): string {
  return `${setPrefix}-${collectorNumber}`;
}

// Catalog set labels and TCGCSV abbreviations differ. Name-check every joined product.
const PRICE_SET_ALIASES: Record<string, string> = {
  DTR: 'DTR1E', 'DTR 1st': 'DTR1E', 'DTR Alter': 'DTRAE', AMB: 'AMB1E', 'AMB 1st': 'AMB1E',
  'PTM 1st': 'PTM', 'RDO 1st': 'RDO', 'PRD 1st': 'PRD', 'ALC 1st': 'ALC', 'MRC 1st': 'MRC', 'HVN 1st': 'HVN',
  'MRC Alter': 'MH Alter', 'ReC-AUR': 'AURR', 'ReC-BRV': 'BRLVST', 'ReC-IDY': 'IDLCRS', 'ReC-HVF': 'HVNFV',
};
export function tcgcsvPriceKey(setPrefix: string, collectorNumber: string): string {
  return priceKey(PRICE_SET_ALIASES[setPrefix] ?? setPrefix, collectorNumber);
}

/** ~1 year of weekly snapshots — pricing keeps its original once-a-week cadence (`GATCG_SKIP_PRICING`,
 * see .github/workflows/data-refresh.yml) even though the rest of the pipeline runs daily. Tunable,
 * not final. Bounds `PriceHistoryData` to a flat steady-state size instead of growing forever. */
export const PRICE_HISTORY_MAX_POINTS = 52;

/** One snapshot of a single edition's market price. Only `market` is tracked (not the full low/mid/high spread) — a trend line only needs one number per point, and `market` is already the number treated as "the real price" everywhere else in this codebase. */
export interface PriceHistoryPoint {
  /** Product provenance; absent on legacy snapshots whose variant identity is unknown. */
  tcgplayerProductId?: number;
  /** The pipeline run's `generatedAt` that produced this point. */
  date: string;
  normalMarket: number | null;
  foilMarket: number | null;
}

export interface PriceHistoryData {
  generatedAt: string;
  /** Keyed by `priceKey(setPrefix, collectorNumber)` — same join key as `PriceData.prices`. Chronological oldest-first, capped to `PRICE_HISTORY_MAX_POINTS` per edition. */
  history: Record<string, PriceHistoryPoint[]>;
}

/** Only the uninterrupted tail for the currently quoted product can describe its price trend.
 * Keep legacy samples in storage, but never compare an ordinary printing with a Curio variant. */
export function currentProductHistory(points: readonly PriceHistoryPoint[], productId: number | undefined): PriceHistoryPoint[] {
  if (productId === undefined) return [];
  let start = points.length;
  while (start > 0 && points[start - 1].tcgplayerProductId === productId) start--;
  return points.slice(start);
}
