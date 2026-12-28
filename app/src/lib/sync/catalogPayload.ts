import type { Card, CardEdition, CardSet } from "../../../../shared/src/api-types.ts";

export const CATALOG_ASSET = "catalog/cards-v2.bin";
export type Catalog = { generatedAt: string; cards: Card[] };
type PackedEdition = Omit<CardEdition, "set"> & { set: number };
type PackedCard = Omit<Card, "editions" | "result_editions"> & {
  editions: PackedEdition[];
  result_editions?: (number | CardEdition)[];
};
export type CatalogPayload = { version: 2; generatedAt: string; sets: CardSet[]; cards: PackedCard[] };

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
  return { version: 2, generatedAt, sets, cards: packed };
}

function lookup<T>(items: T[], index: number): T {
  if (!Number.isInteger(index) || !items[index]) throw new Error("Invalid catalog reference");
  return items[index];
}

/** Consume a freshly parsed payload. Shared editions and sets are immutable. */
export function unpackCatalog(payload: CatalogPayload): Catalog {
  const { version, generatedAt, sets, cards } = payload;
  if (version !== 2 || !Array.isArray(sets) || !Array.isArray(cards)) throw new Error("Invalid catalog payload");
  const restored = cards.map(({ result_editions, ...base }) => {
    const editions = base.editions.map(edition => ({ ...edition, set: lookup(sets, edition.set) }));
    const results = result_editions?.map(item => typeof item === "number" ? lookup(editions, item) : item);
    return { ...base, editions, ...(results ? { result_editions: results } : {}) };
  });
  return { generatedAt, cards: restored };
}

// Each line is an independent JSON value. Escaped line breaks inside card
// text remain part of the value, and gzip still shares a dictionary across pages.
export function encodeCatalog(catalog: Catalog): string {
  const { cards, ...header } = packCatalog(catalog);
  const lines = [JSON.stringify({ ...header, count: cards.length })];
  for (let i = 0; i < cards.length; i += 50) lines.push(JSON.stringify(cards.slice(i, i + 50)));
  return lines.join("\n");
}

function yieldForInput() {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield?.() ?? new Promise<void>(resolve => setTimeout(resolve, 0));
}

/** Yield between pages, before opening any IndexedDB transaction. */
export async function decodeCatalog(text: string, execution: "page" | "worker" = "page"): Promise<Catalog> {
  const lines = text.split("\n");
  const header = JSON.parse(lines[0]);
  const cards: Card[] = [];
  let start = performance.now();
  for (let i = 1; i < lines.length; i++) {
    const page = unpackCatalog({ ...header, cards: JSON.parse(lines[i]) });
    cards.push(...page.cards);
    if (execution === "page" && performance.now() - start >= 12) {
      await yieldForInput();
      start = performance.now();
    }
  }
  if (!cards.length || cards.length !== header.count) throw new Error("Incomplete catalog payload");
  return { generatedAt: header.generatedAt, cards };
}
