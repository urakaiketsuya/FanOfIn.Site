import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { CardPriceEntry, PriceData } from "@gatcg/shared";
import { selectGroupPrices } from "./select.js";
import { writeJsonAtomic } from "../lib/atomicWrite.js";
import { sleep } from "../lib/http.js";
import { findGrandArchiveCategoryId, fetchGroups, fetchProducts, fetchPrices } from "./tcgcsv.js";

import { addMerlinMarketplacePrices, type PrintingIndex } from "./cruxsight.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../data");
const PRICES_PATH = path.join(DATA_DIR, "prices.json");
const GROUP_REQUEST_DELAY_MS = 150;

export async function buildPrices(): Promise<PriceData> {
  const categoryId = await findGrandArchiveCategoryId();
  const groups = await fetchGroups(categoryId);
  console.log(`pricing: ${groups.length} TCGCSV groups for Grand Archive (category ${categoryId})`);

  const prices: Record<string, CardPriceEntry> = {};

  for (const group of groups) {
    const [products, priceRows] = await Promise.all([
      fetchProducts(categoryId, group.groupId),
      fetchPrices(categoryId, group.groupId),
    ]);

    Object.assign(prices, selectGroupPrices(group, products, priceRows));

    await sleep(GROUP_REQUEST_DELAY_MS);
  }

  const previous = await readFile(PRICES_PATH, "utf8").then(
    raw => (JSON.parse(raw) as PriceData).prices,
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return {};
      throw error;
    },
  );
  const refreshMerlin = process.env.GATCG_CRUXSIGHT_PRICING === "1";
  if (refreshMerlin || Object.values(previous).some(entry => entry.merlinMarketplace)) {
    const printings: PrintingIndex = JSON.parse(await readFile(path.join(DATA_DIR, "card-printings.json"), "utf8"));
    await addMerlinMarketplacePrices(prices, printings, refreshMerlin ? undefined : null, previous);
  }

  console.log(`pricing: resolved prices for ${Object.keys(prices).length} card editions`);

  return { generatedAt: new Date().toISOString(), prices };
}

export async function writePrices(data: PriceData): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeJsonAtomic(PRICES_PATH, data, 0);
}
