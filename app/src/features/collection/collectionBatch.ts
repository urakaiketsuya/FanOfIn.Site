import { collectionEntryKey, isCardFinish, type CardFinish } from "@gatcg/shared";
import { collectionTotalsByCard, deckCardRequirements, type Card, type CollectionEntry, type CollectionUpdateLine, type OmnidexDecklist, type SavedDeck } from "@gatcg/shared";

export { RARITY_LABELS as COLLECTION_RARITY_LABELS } from "../cards/rarities";

export const DEFAULT_SET_RARITY_QUANTITIES: Record<number, number> = {
  1: 4,
  2: 4,
  3: 1,
  4: 0,
  5: 0,
  6: 0,
  7: 0,
  8: 0,
  9: 0,
};

export function collectionCsv(entries: CollectionEntry[]): string {
  return ["card_uuid,card_name,edition_uuid,set_prefix,collector_number,owned_quantity,proxy_quantity,finish", ...entries.map((entry) => [entry.cardUuid, '"' + entry.cardName.replaceAll('"', '""') + '"', entry.editionUuid ?? "", entry.setPrefix ?? "", entry.collectorNumber ?? "", entry.ownedQuantity, entry.proxyQuantity, entry.finish ?? "unspecified"].join(","))].join("\n");
}

export function missingCollectionList(lines: { card: string; missing: number }[]): string {
  return lines.map((line) => `${line.missing} ${line.card}`).join("\n");
}

function cardKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function deckCollectionLines(decklist: OmnidexDecklist, cards: Card[], includeSideboard: boolean): CollectionUpdateLine[] {
  const cardsByName = new Map(cards.map((card) => [cardKey(card.name), card]));
  const quantities = new Map<string, CollectionUpdateLine>();
  const requirements = deckCardRequirements(includeSideboard ? decklist : { ...decklist, sideboard: [] });
  for (const [key, line] of requirements) {
    const card = cardsByName.get(key);
    if (!card) continue;
    const current = quantities.get(card.uuid);
    if (current) current.quantity += line.quantity;
    else quantities.set(card.uuid, { cardUuid: card.uuid, cardName: card.name, quantity: line.quantity });
  }
  return Array.from(quantities.values()).sort((a, b) => a.cardName.localeCompare(b.cardName));
}

/** Infer one collection from several lists without treating repeat appearances as extra purchases. */
export function decklistsCollectionBackfillLines(decklists: OmnidexDecklist[], cards: Card[], maxCopies = 4): CollectionUpdateLine[] {
  const cardsByName = new Map(cards.map((card) => [cardKey(card.name), card]));
  const quantities = new Map<string, CollectionUpdateLine>();
  for (const decklist of decklists) {
    const deckQuantities = new Map<string, { cardName: string; quantity: number }>();
    for (const line of [...decklist.main, ...decklist.material, ...decklist.sideboard]) {
      const key = cardKey(line.card);
      const current = deckQuantities.get(key);
      if (current) current.quantity += line.quantity;
      else deckQuantities.set(key, { cardName: line.card, quantity: line.quantity });
    }
    for (const [key, line] of deckQuantities) {
      const card = cardsByName.get(key);
      if (!card) continue;
      const quantity = Math.min(maxCopies, line.quantity);
      const current = quantities.get(card.uuid);
      if (!current || quantity > current.quantity) quantities.set(card.uuid, { cardUuid: card.uuid, cardName: card.name, quantity });
    }
  }
  return Array.from(quantities.values()).sort((a, b) => a.cardName.localeCompare(b.cardName));
}

export function setRarityCollectionLines(cards: Card[], setPrefix: string, quantities: Readonly<Record<number, number>>): CollectionUpdateLine[] {
  const lines: CollectionUpdateLine[] = [];
  for (const card of cards) {
    const matchingRarities = new Set(card.editions.filter((edition) => edition.set.prefix === setPrefix).map((edition) => edition.rarity));
    const quantity = Math.max(0, ...Array.from(matchingRarities, (rarity) => quantities[rarity] ?? 0));
    if (quantity > 0) lines.push({ cardUuid: card.uuid, cardName: card.name, quantity });
  }
  return lines.sort((a, b) => a.cardName.localeCompare(b.cardName));
}

export interface SharedCardUsage {
  card: string;
  totalRequired: number;
  owned: number;
  missing: number;
  decks: { deckId: string; title: string; quantity: number }[];
}

/**
 * For each given card name, tallies how many total copies the user's saved decks need and which
 * decks need them, checked against one pooled collection – the case where a limited physical
 * playset has to move between decks rather than living fully in each at once (e.g. two decks each
 * running 4x of a card the owner only has 4 copies of). Always returns one entry per requested
 * card, even one currently in 0 or 1 decks (`decks` just comes back short) – callers pick which
 * cards to ask about (typically the user's own "watched" list), not this function.
 */
export function watchedCardUsage(cardNames: string[], decks: SavedDeck[], entries: CollectionEntry[], includeSideboard = true): SharedCardUsage[] {
  const owned = new Map(Array.from(collectionTotalsByCard(entries), ([key, value]) => [key, value.ownedQuantity]));
  const usageByKey = new Map<string, SharedCardUsage>();
  for (const name of cardNames) {
    const key = cardKey(name);
    if (!usageByKey.has(key)) usageByKey.set(key, { card: name, totalRequired: 0, owned: owned.get(key) ?? 0, missing: 0, decks: [] });
  }
  for (const deck of decks) {
    const sections = includeSideboard ? [deck.decklist.main, deck.decklist.material, deck.decklist.sideboard] : [deck.decklist.main, deck.decklist.material];
    const deckQuantities = new Map<string, number>();
    for (const line of sections.flat()) {
      const key = cardKey(line.card);
      if (!usageByKey.has(key)) continue;
      deckQuantities.set(key, (deckQuantities.get(key) ?? 0) + line.quantity);
    }
    for (const [key, quantity] of deckQuantities) {
      const entry = usageByKey.get(key)!;
      entry.totalRequired += quantity;
      entry.decks.push({ deckId: deck.id, title: deck.title, quantity });
    }
  }
  const usage = Array.from(usageByKey.values());
  for (const entry of usage) {
    entry.missing = Math.max(0, entry.totalRequired - entry.owned);
    entry.decks.sort((a, b) => b.quantity - a.quantity || a.title.localeCompare(b.title));
  }
  return usage.sort((a, b) => b.missing - a.missing || b.totalRequired - a.totalRequired || a.card.localeCompare(b.card));
}

/**
 * Build one deduplicated shopping/shortage view across every saved deck. Quantities represent
 * simultaneously sleeving all lists: each card appears once, while repeated use across decks is
 * added together and compared with the user's one physical pool.
 */
export function crossDeckCollectionShortages(decks: SavedDeck[], entries: CollectionEntry[], includeSideboard = true): SharedCardUsage[] {
  const names = new Map<string, string>();
  for (const deck of decks) {
    const sections = includeSideboard ? [deck.decklist.main, deck.decklist.material, deck.decklist.sideboard] : [deck.decklist.main, deck.decklist.material];
    for (const line of sections.flat()) {
      const key = cardKey(line.card);
      if (!names.has(key)) names.set(key, line.card.trim().replace(/\s+/g, " "));
    }
  }
  return watchedCardUsage([...names.values()], decks, entries, includeSideboard).filter((entry) => entry.missing > 0);
}

export function summarizeAtLeastChanges(lines: CollectionUpdateLine[], entries: CollectionEntry[]): { affectedCards: number; addedCopies: number; coveredCards: number } {
  const owned = new Map<string, number>();
  for (const entry of entries) owned.set(entry.cardUuid, (owned.get(entry.cardUuid) ?? 0) + entry.ownedQuantity);
  let affectedCards = 0; let addedCopies = 0; let coveredCards = 0;
  for (const line of lines) {
    const current = owned.get(line.cardUuid) ?? 0;
    if (current >= line.quantity) coveredCards += 1;
    else { affectedCards += 1; addedCopies += line.quantity - current; }
  }
  return { affectedCards, addedCopies, coveredCards };
}

/** Read current exports and legacy card-level CSV without guessing finish. */
export function parseCollectionCsv(text: string, cards: Card[]): { lines: CollectionUpdateLine[]; unresolved: string[] } {
  const byName = new Map(cards.map(card => [card.name.toLocaleLowerCase("en-US"), card]));
  const byUuid = new Map(cards.map(card => [card.uuid, card]));
  const merged = new Map<string, CollectionUpdateLine>();
  const unresolved: string[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    const columns = raw.match(/(?:"([^"]*(?:""[^"]*)*)"|([^,]*))(?:,|$)/g)?.map(part => part.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"').trim()) ?? [];
    if (index === 0) {
      const [first, second] = columns.map(column => column.toLowerCase().replaceAll(" ", "_"));
      if ((first === "card_uuid" && second === "card_name") ||
          (first === "quantity" && ["card", "name", "card_name"].includes(second))) continue;
    }
    const exported = byUuid.has(columns[0]);
    const modern = exported && columns.length >= 7;
    const card = exported ? byUuid.get(columns[0]) : byName.get((columns[1] ?? "").toLocaleLowerCase("en-US"));
    const quantity = Number(columns[modern ? 5 : exported ? 2 : 0]);
    const proxyQuantity = Number(columns[modern ? 6 : exported ? 3 : 2] || 0);
    const finish = (modern ? columns[7] || "unspecified" : "unspecified") as CardFinish;
    const editionUuid = modern ? columns[2] || undefined : undefined;
    const edition = card?.editions.find(row => row.uuid === editionUuid);
    if (!card || !Number.isInteger(quantity) || quantity < 0 || quantity > 9999 || !Number.isInteger(proxyQuantity) || proxyQuantity < 0 || proxyQuantity > 9999 || !isCardFinish(finish) || (editionUuid && !edition)) { unresolved.push(raw); continue; }
    const line: CollectionUpdateLine = { cardUuid: card.uuid, cardName: card.name, editionUuid, setPrefix: edition?.set.prefix, collectorNumber: edition?.collector_number, finish, quantity, proxyQuantity };
    const key = collectionEntryKey(line), existing = merged.get(key);
    if (existing) { existing.quantity += quantity; existing.proxyQuantity = (existing.proxyQuantity ?? 0) + proxyQuantity; }
    else merged.set(key, line);
  }
  return { lines: [...merged.values()], unresolved };
}
