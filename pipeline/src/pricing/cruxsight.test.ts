import assert from "node:assert/strict";
import test from "node:test";
import type { CardPriceEntry } from "@gatcg/shared";
import { fillCommunityPrices } from "./cruxsight.js";

test("community sales fill only missing finishes for uniquely matched printings", async () => {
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
      { name: "NONFOIL", summaries: [sale] },
      { name: "FOIL", summaries: [sale, { ...sale, currency: "EUR", date: "2026-05-24" }] },
    ],
  }];
  const filled = await fillCommunityPrices(prices, {
    "4MLJvZNYeu": ["7JjxD8xRVq", "Abnegation", "PTM", "178"],
    alternate: ["7JjxD8xRVq", "Abnegation", "P25", "019"],
    regular: ["7JjxD8xRVq", "Abnegation", "P25", "019"],
    wrongEdition: ["7JjxD8xRVq", "Abnegation", "PTM", "179"],
  }, async () => editions);
  assert.equal(filled, 1);
  assert.equal(prices["PTM-178"].normal, normal);
  assert.equal(prices["PTM-178"].foil?.market, 60);
  assert.deepEqual(prices["PTM-178"].foil?.communitySale, { source: "cruxsight", date: sale.date });
  assert.deepEqual(Object.keys(prices), ["PTM-178"]);
});
