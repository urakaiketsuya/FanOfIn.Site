import type { Card } from "@gatcg/shared";
import { db, type CardPage, type SyncMetaRow } from "./index";
import { publishedCardUpdates } from "../sync/publishedCards";

const PAGE_SIZE = 50;
// Pre-PWA clients read only db.cards and skip bootstrap when cards-published
// matches. That marker must never describe rows packed into cardPages.
export const PAGED_CATALOG = "cards-paged";
export const LEGACY_CATALOG = "cards-published";

// Hand the committed rows to the live query without keeping a second catalog
// alive. Another tab, a reload or garbage collection simply takes the disk path.
let committed: { generatedAt: string; rows: WeakRef<Card[]> } | undefined;

// The original UUID store holds legacy data and incremental API writes. Its
// records supersede the snapshot until the next published refresh.
function mergeCards(pages: CardPage[], changes: Card[]) {
  const cards = new Map<string, Card>();
  for (const page of pages) for (const card of page.cards) cards.set(card.uuid, card);
  for (const card of changes) cards.set(card.uuid, card);
  return cards;
}

function byUuid(a: Card, b: Card) {
  return a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0;
}

// Check only keys on warm starts. A missing last page cannot be detected
// from contiguous keys alone, so persist the actual merged page count.
function completePages(snapshot: SyncMetaRow, keys: number[]) {
  return keys.length > 0 && keys.length === snapshot.pageCount && keys.every((key, index) => key === index);
}

export function hasCompleteSnapshot() {
  return db.transaction("r", db.syncMeta, db.cardPages, async () => {
    const snapshot = await db.syncMeta.get(PAGED_CATALOG);
    return !!snapshot && completePages(snapshot, await db.cardPages.toCollection().primaryKeys());
  });
}

export async function catalogIsCurrent(generatedAt: string, snapshot: SyncMetaRow | undefined, legacy: SyncMetaRow | undefined) {
  if (legacy) return legacy.lastSyncedAt > generatedAt || !!snapshot && snapshot.lastSyncedAt > generatedAt;
  if (!snapshot) return false;
  // Never replace a newer publication with an older response, even during repair.
  if (snapshot.lastSyncedAt !== generatedAt) return snapshot.lastSyncedAt > generatedAt;
  return completePages(snapshot, await db.cardPages.toCollection().primaryKeys());
}

export function readCachedCards(): Promise<Card[]> {
  return db.transaction("r", db.cards, db.cardPages, db.syncMeta, async () => {
    // Dexie may start the live query before the writer's promise resolves.
    // Read the marker first so the committed rows are available when checked.
    const [snapshot, keys] = await Promise.all([
      db.syncMeta.get(PAGED_CATALOG), db.cardPages.toCollection().primaryKeys(),
    ]);
    const complete = snapshot && completePages(snapshot, keys);
    if (!complete) committed = undefined;
    if (complete && committed && committed.generatedAt === snapshot.lastSyncedAt) {
      const rows = committed.rows.deref();
      if (rows && await db.cards.count() === 0) return rows;
    }
    // A single getAll deserializes the entire snapshot in one main-thread
    // task. Request individual pages in key order within this read transaction.
    const [changes, pages] = await Promise.all([db.cards.toArray(), db.cardPages.bulkGet(keys)]);
    const present = pages.filter((page): page is CardPage => page !== undefined);
    if (!changes.length) {
      const rows = present.flatMap(page => page.cards);
      // Worker publication can invalidate a read already in flight. Reuse
      // its rows only for the same publication with no incremental writes.
      if (complete) committed = { generatedAt: snapshot.lastSyncedAt, rows: new WeakRef(rows) };
      return rows;
    }
    return [...mergeCards(present, changes).values()].sort(byUuid);
  });
}

export function findCachedCard(field: "slug" | "name", value: string): Promise<Card | undefined> {
  return db.transaction("r", db.cards, db.cardPages, async () => {
    const [change, pages] = await Promise.all([
      db.cards.where(field).equals(value).first(),
      db.cardPages.where(field === "slug" ? "slugs" : "names").equals(value).toArray(),
    ]);
    const matches = pages.flatMap(page => page.cards.filter(card => card[field] === value));
    if (!matches.length) return change;
    // An API update may have renamed a card. Do not expose its old name or slug.
    const overrides = await db.cards.bulkGet(matches.map(card => card.uuid));
    const candidates = matches.filter((_, index) => !overrides[index]);
    if (change) candidates.push(change);
    return candidates.sort(byUuid)[0];
  });
}

export async function installCatalog({ generatedAt, cards }: { generatedAt: string; cards: Card[] }, execution: "page" | "worker" = "page") {
  const rows = await db.transaction("rw", db.cards, db.cardPages, db.syncMeta, async () => {
    // Another tab may have installed a newer snapshot while this one waited.
    const [latest, legacy] = await db.syncMeta.bulkGet([PAGED_CATALOG, LEGACY_CATALOG]);
    if (await catalogIsCurrent(generatedAt, latest, legacy)) return;
    const meta = await db.syncMeta.get("cards");
    const [previous, changes] = await Promise.all([db.cardPages.toArray(), db.cards.toArray()]);
    const merged = mergeCards(previous, changes);
    const updates = publishedCardUpdates(cards, cards.map(card => merged.get(card.uuid)));
    for (const card of updates) merged.set(card.uuid, card);

    const ordered = [...merged.values()].sort(byUuid);
    const pages: CardPage[] = [];
    for (let i = 0; i < ordered.length; i += PAGE_SIZE) {
      const rows = ordered.slice(i, i + PAGE_SIZE);
      pages.push({ page: pages.length, cards: rows, names: rows.map(c => c.name), slugs: rows.map(c => c.slug) });
    }
    await db.cardPages.clear();
    // The worker can queue the entire snapshot. Keep smaller write batches
    // for the page fallback so it can process input between structured clones.
    const batchSize = execution === "worker" ? pages.length : 3;
    for (let i = 0; i < pages.length; i += batchSize) {
      await db.cardPages.bulkPut(pages.slice(i, i + batchSize));
    }
    await db.cards.clear();
    await db.syncMeta.delete(LEGACY_CATALOG);
    const cursor = cards.reduce((max, card) => card.last_update > max ? card.last_update : max, meta?.cursor ?? "");
    await db.syncMeta.put({ key: PAGED_CATALOG, lastSyncedAt: generatedAt, cursor: null, pageCount: pages.length });
    await db.syncMeta.put({ key: "cards", lastSyncedAt: generatedAt, cursor });
    return ordered;
  });
  if (rows) committed = { generatedAt, rows: new WeakRef(rows) };
}
