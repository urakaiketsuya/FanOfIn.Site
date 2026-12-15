import type { Card, CardEdition, CollectionEntry, CollectionUpdateLine } from "@gatcg/shared";
import { filterCards, type CardFilterState } from "../cards/filters";

type Member = { card: Card; editions: CardEdition[] };

export function matchingPrintings(cards: Card[], filters: CardFilterState): Member[] {
  // Re-evaluate the whole query against one edition so facets cannot match siblings.
  const singles = cards.flatMap(card => card.editions.map(edition => ({ ...card, editions: [edition] })));
  const allowed = new Set(filterCards(singles, filters).map(card => card.editions[0].uuid));
  return cards.map(card => ({ card, editions: card.editions.filter(edition => allowed.has(edition.uuid)) }));
}

export function printingRows(members: Member[], entries: CollectionEntry[]) {
  const unidentified = new Set<string>();
  const pools = new Map<string, CollectionEntry[]>();
  for (const entry of entries) {
    if (!entry.editionUuid) {
      if (entry.ownedQuantity > 0) unidentified.add(entry.cardUuid);
      continue;
    }
    const pool = pools.get(entry.editionUuid) ?? [];
    pool.push(entry);
    pools.set(entry.editionUuid, pool);
  }
  const seen = new Set<string>();
  return members.flatMap(({ card, editions }) => editions.flatMap(edition => {
    if (seen.has(edition.uuid)) return [];
    seen.add(edition.uuid);
    const copies = pools.get(edition.uuid) ?? [];
    const owned = copies.reduce((total, entry) => total + entry.ownedQuantity, 0);
    return [{ card, edition, copies, owned, needsIdentification: !owned && unidentified.has(card.uuid) }];
  }));
}

type Row = ReturnType<typeof printingRows>[number] & { targetFinish?: "foil" | "nonfoil" };
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

// Sort by the confirmed inventory so draft edits cannot move a tile or reset pagination.
export function comparePrintings(a: Row, b: Row, sort: string, saved?: ReadonlyMap<string, number>) {
  const left = a.edition, right = b.edition;
  const name = natural.compare(a.card.name, b.card.name);
  const primary = sort === "name" ? name : sort === "name-desc" ? -name :
    sort === "owned" ? (saved?.get(right.uuid) ?? b.owned) - (saved?.get(left.uuid) ?? a.owned) : sort === "rarity-desc" ? right.rarity - left.rarity :
    sort === "rarity" ? left.rarity - right.rarity : 0;
  return primary || natural.compare(left.set.prefix, right.set.prefix)
    || Number(!left.collector_number) - Number(!right.collector_number)
    || natural.compare(left.collector_number, right.collector_number) * (sort === "descending" ? -1 : 1)
    || name || left.uuid.localeCompare(right.uuid);
}

// More than one occupied finish requires an explicit choice in Manage copies.
export function printingAdjustment({ card, edition, copies, targetFinish }: Pick<Row, "card" | "edition" | "copies" | "targetFinish">, delta: 1 | -1): CollectionUpdateLine | undefined {
  const eligible = targetFinish ? copies.filter(entry => entry.finish === targetFinish) : copies;
  const occupied = eligible.filter(entry => entry.ownedQuantity > 0);
  if (delta < 0 && occupied.length !== 1) return;
  const pool = delta < 0 ? occupied[0] : targetFinish ? eligible[0] : copies.find(entry => !entry.finish || entry.finish === "unspecified");
  const quantity = (pool?.ownedQuantity ?? 0) + delta;
  if (quantity > 9999) return;
  return {
    cardUuid: card.uuid, cardName: card.name, editionUuid: edition.uuid,
    setPrefix: edition.set.prefix, collectorNumber: edition.collector_number,
    finish: targetFinish ?? pool?.finish ?? "unspecified", quantity, proxyQuantity: pool?.proxyQuantity ?? 0,
  };
}

/** A set operation always uses one exact catalog prefix, independent of browse filters. */
export function setPrintingRows(cards: Card[], entries: CollectionEntry[], prefix: string) {
  if (!prefix) return [];
  const members = cards.flatMap(card => {
    const editions = card.editions.filter(edition => edition.set.prefix === prefix);
    return editions.length ? [{ card, editions }] : [];
  });
  return printingRows(members, entries).sort((a, b) => comparePrintings(a, b, "number"));
}

export function previewPrintings(rows: Row[], action: "add" | "complete", range?: { from: string; to: string }) {
  const from = range?.from.trim().replace(/^#/, "").trim();
  const to = range?.to.trim().replace(/^#/, "").trim();
  const error = range && (!from || !to) ? "Enter both collector numbers."
    : from && to && natural.compare(from, to) > 0 ? "The first number must come before or equal the last." : "";
  const targets = error ? [] : rows.filter(({ edition }) => {
    const number = edition.collector_number?.trim();
    return !from || !to || (number && natural.compare(number, from) >= 0 && natural.compare(number, to) <= 0);
  });
  const changes = targets.flatMap(row => {
    if (action === "complete" && row.owned > 0) return [];
    const line = printingAdjustment(row, 1);
    return line ? [{ row, line }] : [];
  });
  return { error, changes, count: targets.length, unchanged: targets.length - changes.length };
}
