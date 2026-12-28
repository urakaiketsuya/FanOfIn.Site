import type { Card } from "@gatcg/shared";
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

async function refreshPublishedCards() {
  const installed = await db.syncMeta.get("cards-published");
  // A cold start needs the file regardless of the manifest. Older publishers
  // and unavailable manifests fall back to validating the catalog itself.
  if (installed && (await loadManifest())["card-catalog"] === installed.lastSyncedAt) return;
  const response = await fetch("/data/card-catalog.json", { cache: "no-cache" });
  if (!response.ok) return;
  const published = await response.json() as { generatedAt: string; cards: Card[] };
  if (!Number.isFinite(Date.parse(published.generatedAt)) || !published.cards?.length ||
      published.cards.some(card => !card.uuid || !card.last_update || !Array.isArray(card.editions))) {
    throw new Error("Incomplete published catalog");
  }
  await installCatalog(published);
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
