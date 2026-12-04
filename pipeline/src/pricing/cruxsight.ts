import { priceKey, type CardPriceEntry, type PriceQuote } from "@gatcg/shared";
import { sleep } from "../lib/http.js";

export type PrintingIndex = Record<string, [cardId: string, name: string, prefix: string, number: string]>;

type Summary = { type: string; currency: string; amount: number; date: string };
type Edition = {
  uuid: string;
  set_prefix: string;
  collector_number: string;
  variants: { name: string; summaries: Summary[] }[];
};

const finishes = [["normal", "NONFOIL"], ["foil", "FOIL"]] as const;

function latestSale(summaries: Summary[], today: string): PriceQuote | undefined {
  const sales = summaries.filter(sale => sale.type === "last_sale" && sale.currency === "USD"
    && Number.isFinite(sale.amount) && sale.amount > 0
    && /^\d{4}-\d{2}-\d{2}$/.test(sale.date) && Number.isFinite(Date.parse(sale.date))
    && new Date(sale.date).toISOString().startsWith(sale.date) && sale.date <= today);
  sales.sort((a, b) => b.date.localeCompare(a.date) || a.amount - b.amount);
  const sale = sales[0];
  if (sale) {
    return { low: null, mid: null, high: null, market: sale.amount, communitySale: { source: "cruxsight", date: sale.date } };
  }
}

async function fetchEditions(cardId: string): Promise<Edition[]> {
  const url = new URL("/api/prices", "https://www.cruxsight.com");
  url.searchParams.set("card_uuid", cardId);
  const response = await fetch(url, {
    headers: { "User-Agent": "FanOfInsight pricing pipeline" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Cruxsight responded with HTTP ${response.status}`);
  const body = await response.json();
  if (!body || typeof body !== "object" || !("editions" in body) || !Array.isArray(body.editions)) throw new Error("Unexpected Cruxsight pricing response");
  return body.editions;
}

export async function fillCommunityPrices(
  prices: Record<string, CardPriceEntry>,
  printings: PrintingIndex,
  loadEditions = fetchEditions,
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
    if (keyCounts.get(key) !== 1 || (entry && entry.cardName !== name)
      || (entry?.normal?.market != null && entry?.foil?.market != null)) continue;
    const candidates = byCard.get(cardId) ?? [];
    candidates.push([uuid, key, name]);
    byCard.set(cardId, candidates);
  }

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
          if (entry[finish]?.market != null) continue;
          const summaries = edition.variants.find(row => row.name === variant)?.summaries ?? [];
          const sale = latestSale(summaries, today);
          if (!sale) continue;
          entry[finish] = sale;
          prices[key] = entry;
          filled++;
        }
      }
    } catch (error) {
      console.warn("pricing: stopped Cruxsight lookups", error);
      break;
    }
  }
  console.log(`pricing: filled ${filled} missing finishes from Cruxsight community sales`);
  return filled;
}
