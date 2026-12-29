import { CATALOG_ASSET, decodeCatalog, type Catalog } from "./catalogPayload";
import { installCatalog } from "../db/cardCache";

function validateCatalog(published: Catalog) {
  if (!Number.isFinite(Date.parse(published.generatedAt)) || !published.cards?.length ||
      published.cards.some(card => !card.uuid || !card.last_update || !Array.isArray(card.editions))) {
    throw new Error("Incomplete published catalog");
  }
  return published;
}

async function fetchPublishedCards(expected: string | undefined, execution: "page" | "worker"): Promise<Catalog | undefined> {
  if (import.meta.env?.PROD && typeof DecompressionStream !== "undefined") {
    try {
      const response = await fetch(`/${CATALOG_ASSET}`, { cache: "no-cache" });
      if (response.ok && response.body) {
        const json = new Response(response.body.pipeThrough(new DecompressionStream("gzip")));
        const catalog = validateCatalog(await decodeCatalog(await json.text(), execution));
        if (!expected || catalog.generatedAt === expected) return catalog;
      }
    } catch {
      // A missing or damaged build asset must not block the canonical snapshot.
    }
  }
  const response = await fetch("/data/card-catalog.json", { cache: "no-cache" });
  return response.ok ? validateCatalog(await response.json()) : undefined;
}

export async function installPublishedCards(expected: string | undefined, execution: "page" | "worker" = "page") {
  const published = await fetchPublishedCards(expected, execution);
  if (published) await installCatalog(published, execution);
}
