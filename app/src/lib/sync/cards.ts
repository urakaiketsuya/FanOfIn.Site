import { CATALOG_ASSET, decodeCatalog, type Catalog } from "./catalogPayload";
import { gatcgApi } from "../api/client";
import { installCatalog } from "../db/cardCache";
import { loadManifest } from "./publishedManifest";
import { db } from "../db";

export interface SyncProgress {
  phase: "idle" | "syncing" | "done" | "error";
  fetched: number;
  total: number | null;
}

const PAGE_SIZE = 50;

function validateCatalog(published: Catalog) {
  if (!Number.isFinite(Date.parse(published.generatedAt)) || !published.cards?.length ||
      published.cards.some(card => !card.uuid || !card.last_update || !Array.isArray(card.editions))) {
    throw new Error("Incomplete published catalog");
  }
  return published;
}

async function fetchPublishedCards(expected?: string): Promise<Catalog | undefined> {
  if (import.meta.env?.PROD && typeof DecompressionStream !== "undefined") {
    try {
      const response = await fetch(`/${CATALOG_ASSET}`, { cache: "no-cache" });
      if (response.ok && response.body) {
        const json = new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
        const catalog = validateCatalog(await decodeCatalog(await json.text()));
        if (!expected || catalog.generatedAt === expected) return catalog;
      }
    } catch {
      // A missing or damaged build asset must not block the canonical snapshot.
    }
  }
  const response = await fetch("/data/card-catalog.json", { cache: "no-cache" });
  return response.ok ? validateCatalog(await response.json()) : undefined;
}

async function refreshPublishedCards() {
  const installed = await db.syncMeta.get("cards-published");
  const expected = installed ? (await loadManifest())["card-catalog"] : undefined;
  if (installed && expected === installed.lastSyncedAt) return;
  const published = await fetchPublishedCards(expected);
  if (published) await installCatalog(published);
}

/**
 * Refreshes new published catalogs on returning visits as well as first use.
 * Then fetches incremental API updates. Published snapshots repair stale legality
 * even when the upstream card timestamp was not advanced. An interruption
 * leaves the previous cursor intact; the next run retries safely. The API is a fallback.
 */
export async function syncCards(onProgress?: (progress: SyncProgress) => void): Promise<void> {
  onProgress?.({ phase: "syncing", fetched: 0, total: null });
  try {
    await refreshPublishedCards();
  } catch {
    // A missing/offline bootstrap falls back to the existing paginated API sync.
  }
  const meta = await db.syncMeta.get("cards");
  const since = meta?.cursor ?? undefined;

  let page = 1;
  let fetched = 0;
  let total: number | null = null;
  let maxLastUpdate = since ?? null;

  onProgress?.({ phase: "syncing", fetched: 0, total: null });

  for (;;) {
    const res = await gatcgApi.searchCards({
      page,
      page_size: PAGE_SIZE,
      sort: "name",
      order: "ASC",
      last_update: since,
    });

    if (res.data.length) {
      await db.cards.bulkPut(res.data);
      fetched += res.data.length;
      for (const card of res.data) {
        if (!maxLastUpdate || card.last_update > maxLastUpdate) maxLastUpdate = card.last_update;
      }
    }

    total = res.total_cards;
    onProgress?.({ phase: "syncing", fetched, total });

    if (!res.has_more) break;
    page += 1;
  }

  await db.syncMeta.put({
    key: "cards",
    lastSyncedAt: new Date().toISOString(),
    cursor: maxLastUpdate,
  });

  onProgress?.({ phase: "done", fetched, total });
}
