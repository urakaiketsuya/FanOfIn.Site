import { priceKey, type CardPriceEntry, type MerlinMarketplaceQuote } from "@gatcg/shared";
import { sleep } from "../lib/http.js";

export type PrintingIndex = Record<string, [cardId: string, name: string, prefix: string, number: string]>;

type Summary = { type: string; currency: string; amount: number; date?: string; count?: number };
type Edition = {
  uuid: string;
  set_prefix: string;
  collector_number: string;
  variants: { name: string; summaries: Summary[] }[];
};

const finishes = [["normal", "NONFOIL"], ["foil", "FOIL"]] as const;

function marketplaceQuote(summaries: Summary[], today: string): MerlinMarketplaceQuote | undefined {
  const usd = summaries.filter(row => row.currency === "USD" && Number.isFinite(row.amount) && row.amount > 0);
  for (const row of usd) {
    if (row.type === "average" && row.count !== undefined && Number.isSafeInteger(row.count) && row.count > 0) {
      return { amount: row.amount, kind: "average", count: row.count };
    }
  }

  let latest: Extract<MerlinMarketplaceQuote, { kind: "lastSale" }> | undefined;
  for (const row of usd) {
    const date = row.date;
    if (row.type !== "last_sale" || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(date)) || !new Date(date).toISOString().startsWith(date) || date > today) continue;
    if (!latest || date > latest.date || (date === latest.date && row.amount < latest.amount)) {
      latest = { amount: row.amount, kind: "lastSale", date };
    }
  }
  return latest;
}

async function fetchEditions(cardId: string): Promise<Edition[]> {
  const url = new URL("/api/prices", "https://www.cruxsight.com");
  url.searchParams.set("card_uuid", cardId);
  const request = () => fetch(url, {
    headers: { "User-Agent": "FanOfInsight pricing pipeline" },
    signal: AbortSignal.timeout(12000),
  });
  let response: Response;
  try {
    response = await request();
  } catch {
    await sleep(1000);
    response = await request();
  }
  if (response.status >= 500) {
    await response.body?.cancel();
    await sleep(1000);
    response = await request();
  }
  if (!response.ok) throw new Error(`Cruxsight responded with HTTP ${response.status}`);
  const body = await response.json();
  if (!body || typeof body !== "object" || !("editions" in body) || !Array.isArray(body.editions)) throw new Error("Unexpected Cruxsight pricing response");
  return body.editions;
}

export async function addMerlinMarketplacePrices(
  prices: Record<string, CardPriceEntry>,
  printings: PrintingIndex,
  loadEditions: typeof fetchEditions | null = fetchEditions,
  previous: Readonly<Record<string, CardPriceEntry>> = {},
): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const keyCounts = new Map<string, number>();
  const byCard = new Map<string, [string, string, string][]>();
  for (const [, , prefix, number] of Object.values(printings)) {
    const key = priceKey(prefix, number);
    keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
  }
  for (const [uuid, [cardId, name, prefix, number]] of Object.entries(printings)) {
    const key = priceKey(prefix, number);
    const entry = prices[key];
    if (keyCounts.get(key) !== 1 || (entry && entry.cardName !== name)) continue;
    const cached = previous[key];
    if (cached?.cardName === name && cached.merlinMarketplace) {
      prices[key] = {
        ...(entry ?? { cardName: name, normal: null, foil: null }),
        merlinMarketplace: { ...cached.merlinMarketplace },
      };
    }
    if (!loadEditions) continue;
    const candidates = byCard.get(cardId) ?? [];
    candidates.push([uuid, key, name]);
    byCard.set(cardId, candidates);
  }

  if (!loadEditions) return 0;

  let filled = 0;
  for (const [cardId, candidates] of byCard) {
    try {
      if (loadEditions === fetchEditions) await sleep(300);
      const editions = await loadEditions(cardId);
      for (const [uuid, key, name] of candidates) {
        const edition = editions.find(row => row.uuid === uuid && priceKey(row.set_prefix, row.collector_number) === key);
        if (!edition) continue;
        const entry = prices[key] ?? { cardName: name, normal: null, foil: null };
        for (const [finish, variant] of finishes) {
          const summaries = edition.variants.find(row => row.name === variant)?.summaries ?? [];
          const sale = marketplaceQuote(summaries, today);
          if (!sale) continue;
          entry.merlinMarketplace ??= {};
          entry.merlinMarketplace[finish] = sale;
          prices[key] = entry;
          filled++;
        }
      }
    } catch (error) {
      console.warn("pricing: stopped Cruxsight lookups; retaining previous quotes where no update was received", error);
      break;
    }
  }
  console.log(`pricing: recorded ${filled} Merlin’s Marketplace finish prices via Cruxsight`);
  return filled;
}
