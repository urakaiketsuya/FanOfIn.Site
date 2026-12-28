import type { Card, CardEdition, CardSet } from "../../../../shared/src/api-types.ts";

export const CATALOG_ASSET = "catalog/cards-v1.bin";
export type Catalog = { generatedAt: string; cards: Card[] };
type PackedEdition = Omit<CardEdition, "set"> & { set: number };
type PackedCard = Omit<Card, "editions" | "result_editions"> & {
  editions: PackedEdition[];
  result_editions?: (number | CardEdition)[];
};
export type CatalogPayload = { version: 1; generatedAt: string; sets: CardSet[]; cards: PackedCard[] };

// Build only. Match whole records so an edition with different metadata, even
// under the same UUID, survives a future upstream change.
export function packCatalog({ generatedAt, cards }: Catalog): CatalogPayload {
  const sets: CardSet[] = [];
  const indexes = new Map<string, number>();
  function setIndex(set: CardSet) {
    const key = JSON.stringify(set);
    const found = indexes.get(key);
    if (found !== undefined) return found;
    indexes.set(key, sets.length);
    return sets.push(set) - 1;
  }
  const packed = cards.map(card => {
    const keys = card.editions.map(edition => JSON.stringify(edition));
    const editions = card.editions.map(edition => ({ ...edition, set: setIndex(edition.set) }));
    const result_editions = card.result_editions?.map(edition => {
      const index = keys.indexOf(JSON.stringify(edition));
      return index < 0 ? edition : index;
    });
    return { ...card, editions, result_editions };
  });
  return { version: 1, generatedAt, sets, cards: packed };
}

function lookup<T>(items: T[], index: number): T {
  if (!Number.isInteger(index) || !items[index]) throw new Error("Invalid catalog reference");
  return items[index];
}

/** Consume a freshly parsed payload. Shared editions and sets are immutable. */
export function unpackCatalog(payload: CatalogPayload): Catalog {
  const { version, generatedAt, sets, cards } = payload;
  if (version !== 1 || !Array.isArray(sets) || !Array.isArray(cards)) throw new Error("Invalid catalog payload");
  const restored = cards.map(({ result_editions, ...base }) => {
    const editions = base.editions.map(edition => ({ ...edition, set: lookup(sets, edition.set) }));
    const results = result_editions?.map(item => typeof item === "number" ? lookup(editions, item) : item);
    return { ...base, editions, ...(results ? { result_editions: results } : {}) };
  });
  return { generatedAt, cards: restored };
}
