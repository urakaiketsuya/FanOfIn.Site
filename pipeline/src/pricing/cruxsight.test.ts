import assert from "node:assert/strict";
import test from "node:test";
import type { CardPriceEntry } from "@gatcg/shared";
import { addMerlinMarketplacePrices } from "./cruxsight.js";

test("marketplace quotes coexist with TCGplayer and prefer valid USD averages", async () => {
  const normal = { market: 12, low: 10, mid: null, high: null };
  const prices: Record<string, CardPriceEntry> = {
    "PTM-178": { cardName: "Abnegation", normal, foil: null, tcgplayerProductId: 665185 },
  };
  const sale = { type: "last_sale", currency: "USD", amount: 60, date: "2026-05-23" };
  const editions = [{
    uuid: "4MLJvZNYeu",
    set_prefix: "PTM",
    collector_number: "178",
    variants: [
      { name: "NONFOIL", summaries: [sale, { type: "average", currency: "USD", amount: 20, count: 3 }] },
      { name: "FOIL", summaries: [sale, { ...sale, currency: "EUR", date: "2026-05-24" }] },
    ],
  }];
  const filled = await addMerlinMarketplacePrices(prices, {
    "4MLJvZNYeu": ["7JjxD8xRVq", "Abnegation", "PTM", "178"],
    alternate: ["7JjxD8xRVq", "Abnegation", "P25", "019"],
    regular: ["7JjxD8xRVq", "Abnegation", "P25", "019"],
    wrongEdition: ["7JjxD8xRVq", "Abnegation", "PTM", "179"],
  }, async () => editions);
  assert.equal(filled, 2);
  assert.equal(prices["PTM-178"].normal, normal);
  assert.equal(prices["PTM-178"].foil, null);
  assert.deepEqual(prices["PTM-178"].merlinMarketplace, {
    normal: { kind: "average", amount: 20, count: 3 },
    foil: { kind: "lastSale", amount: 60, date: sale.date },
  });
  assert.deepEqual(Object.keys(prices), ["PTM-178"]);
});
