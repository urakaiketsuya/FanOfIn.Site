import type { Card } from "@gatcg/shared";
import { db, type CardPage } from "./index";
import { publishedCardUpdates } from "../sync/publishedCards";

const PAGE_SIZE = 50;

// Hand the committed rows to the live query without keeping a second catalog
// alive. Another tab, a reload or garbage collection simply takes the disk path.
let committed: { generatedAt: string; rows: WeakRef<Card[]> } | undefined;

// The original UUID store holds legacy data and incremental API writes. Its
// records supersede the snapshot until the next published refresh.
async function currentCards() {
  const [pages, changes] = await Promise.all([db.cardPages.toArray(), db.cards.toArray()]);
  const cards = new Map<string, Card>();
  for (const page of pages) for (const card of page.cards) cards.set(card.uuid, card);
  for (const card of changes) cards.set(card.uuid, card);
  return cards;
}

function byUuid(a: Card, b: Card) {
  return a.uuid < b.uuid ? -1 : a.uuid > b.uuid ? 1 : 0;
}

export function readCachedCards(): Promise<Card[]> {
  return db.transaction("r", db.cards, db.cardPages, db.syncMeta, async () => {
    // Dexie may start the live query before the writer's promise resolves.
    // Read the marker first so the committed rows are available when checked.
    const snapshot = await db.syncMeta.get("cards-published");
    if (committed && committed.generatedAt === snapshot?.lastSyncedAt) {
      const rows = committed.rows.deref();
      if (rows && await db.cards.count() === 0) return rows;
    }
    return [...(await currentCards()).values()].sort(byUuid);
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

export async function installCatalog({ generatedAt, cards }: { generatedAt: string; cards: Card[] }) {
  const snapshot = await db.syncMeta.get("cards-published");
  if (snapshot && snapshot.lastSyncedAt >= generatedAt) return;

  const rows = await db.transaction("rw", db.cards, db.cardPages, db.syncMeta, async () => {
    // Another tab may have installed a newer snapshot while this one waited.
    const latest = await db.syncMeta.get("cards-published");
    if (latest && latest.lastSyncedAt >= generatedAt) return;
    const meta = await db.syncMeta.get("cards");
    const merged = await currentCards();
    const updates = publishedCardUpdates(cards, cards.map(card => merged.get(card.uuid)));
    for (const card of updates) merged.set(card.uuid, card);

    const ordered = [...merged.values()].sort(byUuid);
    const pages: CardPage[] = [];
    for (let i = 0; i < ordered.length; i += PAGE_SIZE) {
      const rows = ordered.slice(i, i + PAGE_SIZE);
      pages.push({ page: pages.length, cards: rows, names: rows.map(c => c.name), slugs: rows.map(c => c.slug) });
    }
    await db.cardPages.clear();
    // Await small groups of IDB requests to let the browser handle input
    // between structured clones. A timer here would close the transaction.
    for (let i = 0; i < pages.length; i += 3) {
      await db.cardPages.bulkPut(pages.slice(i, i + 3));
    }
    await db.cards.clear();
    const cursor = cards.reduce((max, card) => card.last_update > max ? card.last_update : max, meta?.cursor ?? "");
    await db.syncMeta.put({ key: "cards-published", lastSyncedAt: generatedAt, cursor: null });
    await db.syncMeta.put({ key: "cards", lastSyncedAt: generatedAt, cursor });
    return ordered;
  });
  if (rows) committed = { generatedAt, rows: new WeakRef(rows) };
}
