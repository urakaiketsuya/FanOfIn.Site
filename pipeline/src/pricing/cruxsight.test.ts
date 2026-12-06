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

test("retains published quotes through a partial outage without restoring old TCGplayer prices", async () => {
  const priorSale = { kind: "lastSale", amount: 30, date: "2026-05-23" } as const;
  const previous: Record<string, CardPriceEntry> = {
    "PTM-178": { cardName: "Abnegation", normal: null, foil: null, merlinMarketplace: { normal: priorSale, foil: priorSale } },
    "AMB-094": { cardName: "Absolving Flames", normal: { market: 5, low: null, mid: null, high: null }, foil: null, merlinMarketplace: { normal: priorSale } },
  };
  const printings = {
    abnegation: ["card1", "Abnegation", "PTM", "178"],
    flames: ["card2", "Absolving Flames", "AMB", "094"],
  } satisfies import("./cruxsight.js").PrintingIndex;
  const normal = { market: 12, low: null, mid: null, high: null };
  const prices: Record<string, CardPriceEntry> = {
    "PTM-178": { cardName: "Abnegation", normal, foil: null },
  };

  await addMerlinMarketplacePrices(prices, printings, async id => {
    if (id === "card2") throw new Error("Cruxsight unavailable");
    return [{
      uuid: "abnegation", set_prefix: "PTM", collector_number: "178",
      variants: [{ name: "NONFOIL", summaries: [{ type: "average", amount: 45, currency: "USD", count: 2 }] }],
    }];
  }, previous);

  assert.deepEqual(prices["PTM-178"].merlinMarketplace, { normal: { kind: "average", amount: 45, count: 2 }, foil: priorSale });
  assert.equal(prices["PTM-178"].normal, normal);
  assert.deepEqual(prices["AMB-094"], { cardName: "Absolving Flames", normal: null, foil: null, merlinMarketplace: { normal: priorSale } });
  assert.equal(previous["PTM-178"].merlinMarketplace?.normal, priorSale);

  const offline: Record<string, CardPriceEntry> = {};
  await addMerlinMarketplacePrices(offline, printings, null, previous);
  assert.deepEqual(offline["PTM-178"].merlinMarketplace, previous["PTM-178"].merlinMarketplace);
});
