import { gatcgApi } from "../api/client";
import { refreshCatalog } from "./catalogWorkerClient";
import { loadManifest } from "./publishedManifest";
import { db } from "../db";
import { catalogIsCurrent, hasCompleteSnapshot, LEGACY_CATALOG, PAGED_CATALOG } from "../db/cardCache";

export interface SyncProgress {
  phase: "idle" | "syncing" | "done" | "error";
  fetched: number;
  total: number | null;
  usingSnapshot?: boolean;
}

const PAGE_SIZE = 50;

async function refreshPublishedCards() {
  const [installed, legacy] = await db.syncMeta.bulkGet([PAGED_CATALOG, LEGACY_CATALOG]);
  const expected = installed ? (await loadManifest())["card-catalog"] : undefined;
  if (expected && await catalogIsCurrent(expected, installed, legacy)) return;
  await refreshCatalog(expected);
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
    }).catch(async (error: unknown) => {
      // A failed incremental request must not advance the cursor or block a
      // complete published catalog. Keep storage and cold-start failures visible.
      if (!await hasCompleteSnapshot()) throw error;
      return null;
    });
    if (!res) {
      onProgress?.({ phase: "done", fetched, total, usingSnapshot: true });
      return;
    }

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
