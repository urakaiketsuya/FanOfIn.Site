import { previewCardRarity } from "../../lib/previewCards";
import type { Card } from "@gatcg/shared";

export const RARITY_LABELS: Record<number, string> = {
  1: "Common",
  2: "Uncommon",
  3: "Rare",
  4: "Super Rare",
  5: "Ultra Rare",
  6: "Promotional Rare",
  7: "Collector Super Rare",
  8: "Collector Ultra Rare",
  9: "Collector Promo Rare",
};

export const RARITY_CODES: Readonly<Record<number, string>> = {
  1: "C", 2: "U", 3: "R", 4: "SR", 5: "UR", 6: "PR", 7: "CSR", 8: "CUR", 9: "CPR",
};

export function parseRarityCode(value: string | null | undefined): number | undefined {
  const key = Object.keys(RARITY_CODES).find(code => RARITY_CODES[Number(code)] === value);
  return key === undefined ? undefined : Number(key);
}

export const rarityLabel = (value: string | number) => RARITY_LABELS[Number(value)] ?? `Rarity ${value}`;
export function rarityOptions(cards: Card[]) {
  return [...new Set(cards.flatMap(card => cardRarities(card).filter(rarity => knownRarity(rarity))))].sort((a,b) => a-b).map(value => ({value: String(value), text: rarityLabel(value)}));
}

export const RARITY_SORT_LABELS = {
  rarity: "Rarity low to high",
  "rarity-desc": "Rarity high to low",
} as const;
export type RaritySort = keyof typeof RARITY_SORT_LABELS;

export function isRaritySort(value: string): value is RaritySort {
  return Object.hasOwn(RARITY_SORT_LABELS, value);
}

export function compareRarities(a: number | undefined, b: number | undefined, sort: RaritySort): number {
  if (a === undefined) return b === undefined ? 0 : 1;
  if (b === undefined) return -1;
  return (a - b) * (sort === "rarity-desc" ? -1 : 1);
}

export function cardRarities(card: Card | undefined): number[] {
  const preview = parseRarityCode(previewCardRarity(card));
  return preview === undefined ? card?.editions.map(edition => edition.rarity) ?? [] : [preview];
}

const knownRarity = (value: number) => Number.isFinite(value) && value > 0;
const lowestRarity = (rarities: number[]) => rarities.length ? Math.min(...rarities) : undefined;

export function cardRarity(card: Card | undefined): number | undefined {
  return lowestRarity(cardRarities(card).filter(knownRarity));
}

export type RarityControlsState = { rarity: string; sort: "" | RaritySort };
export const DEFAULT_RARITY_CONTROLS: RarityControlsState = { rarity: "", sort: "" };

export function applyRarity<T>(items: T[], raritiesFor: (item: T) => number[], { rarity, sort }: RarityControlsState): T[] {
  if (!rarity && !sort) return items;
  const selected = Number(rarity);
  const ranked = items.flatMap(item => {
    const rarities = raritiesFor(item).filter(value => knownRarity(value) && (!rarity || value === selected));
    return rarity && !rarities.length ? [] : [{ item, rank: lowestRarity(rarities) }];
  });
  if (sort) ranked.sort((a, b) => compareRarities(a.rank, b.rank, sort));
  return ranked.map(row => row.item);
}
