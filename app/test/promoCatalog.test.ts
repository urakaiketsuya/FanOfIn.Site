import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { Card } from "@gatcg/shared";
import distributions from "../src/features/cards/promos/distributions.json";
import { promoFor, promoPrintings } from "../src/features/cards/promos/distributionLookup";

const cards: Card[] = JSON.parse(readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8")).cards;
const printings = promoPrintings(cards);

test("every published distribution has unique catalog IDs, eligibility and official evidence", () => {
  const ids = distributions.flatMap(row => row.editionIds);
  assert.equal(printings.length, new Set(ids).size);
  const hosts = new Set(["www.gatcg.com", "api.gatcg.com", "ga-mainsite-common.s3.us-west-2.amazonaws.com", "seller.tcgplayer.com", "www.anime-expo.org"]);
  for (const record of distributions) {
    assert.equal(record.editionIds.length, new Set(record.editionIds).size);
    assert.ok(record.method && record.eligibility && record.sources.length && record.editionIds.length);
    for (const source of record.sources) {
      const url = new URL(source);
      assert.equal(url.protocol, "https:");
      if (url.hostname === "storage.googleapis.com") {
        assert.match(url.pathname, /^\/grand-archive-omnidex-prod\.appspot\.com\/season\/[^/]+\.pdf$/);
        assert.match(url.hash, /^#page=\d+$/);
      } else if (url.hostname === "x.com") {
        assert.match(url.pathname, /^\/grandarchivetcg\/status\/\d+$/);
      } else {
        assert.ok(hosts.has(url.hostname), source);
      }
    }
  }
  const review = readFileSync(new URL("../../docs/promo-review.csv", import.meta.url), "utf8");
  const pending = new Set(review.split("\n").map(line => line.split(",")[0]));
  for (const { edition, code } of printings) {
    assert.match(code, /^P2[2-6]$/);
    assert.ok([6, 9].includes(edition.rarity));
    assert.ok(!pending.has(edition.uuid));
  }
});

test("an edition never inherits a distribution from another rarity or matching name", () => {
  const card = cards.find(c => c.name === "Escape the Wreckage")!;
  const editions = card.editions.filter(e => e.set.prefix === "P26");
  assert.equal(promoFor(editions.find(e => e.rarity === 6)!)?.history[0].method, "Lunar Blessings");
  assert.equal(promoFor(editions.find(e => e.rarity === 9)!), undefined);
  assert.equal(promoFor({ ...editions[0], uuid: "new-edition" }), undefined);
});

test("variants are searchable, deduplicated by ID and attached to the selected edition", () => {
  const entry = printings.find(p => p.card.name === "Academy Guide" && p.rarity === "PR")!;
  assert.match(entry.search, /christchurch stamp/);
  const copy = { ...entry.edition, circulationTemplates: entry.edition.circulations };
  assert.deepEqual(promoFor(copy)?.variants, entry.promo.variants);
  assert.ok(entry.promo.variants.length > 0);
});

test("collector number conflicts retain the Index number and identify the printed number", () => {
  const blade = printings.find(p => p.card.name === "Shardforged Blade")!;
  assert.equal(blade.number, "171");
  assert.equal(blade.edition.collector_number, "170");
  assert.match(blade.search, /p25-171/);
});

test("repeat appearances remain searchable without duplicate edition rows", () => {
  const dungeon = printings.filter(p => p.card.name === "Dungeon Guide" && p.code === "P22");
  assert.equal(dungeon.length, 1);
  assert.match(dungeon[0].search, /anime matsuri/);
  assert.equal(dungeon[0].promo.history.length, 3);
});

test("Omnidex rewards distinguish peak rank, final rank and judge requirements", () => {
  const reward = (name: string, rarity = "PR") =>
    printings.find(p => p.card.name === name && p.rarity === rarity && p.promo.history[0].method.includes("·"))!.promo.history[0];
  assert.match(reward("Staggering Strike").eligibility, /Bronze/);
  assert.match(reward("Cone of Frost").eligibility, /Silver/);
  assert.match(reward("Hailstorm Guard").eligibility, /Peak rank of Gold/);
  assert.match(reward("Hailstorm Guard", "CPR").eligibility, /Finish the season in the top 100/);
  assert.match(reward("Acolyte of Cultivation").eligibility, /Platinum/);
  assert.match(reward("Planted Explosive").eligibility, /three events.*8, 14, 19 and 24/);
  const angel = printings.find(p => p.edition.uuid === "91eitudHZg")!;
  assert.equal(angel.edition.collector_number, "021");
  assert.equal(angel.number, "027");
  assert.equal(angel.promo.history[0].availability, "Apr 10, 2026");
});

test("Freezing Hail convention and Regional foils have independent sources", () => {
  const hail = printings.filter(p => p.card.name === "Freezing Hail");
  assert.match(hail.find(p => p.code === "P25")!.promo.history[0].method, /Nova Aokami/);
  assert.match(hail.find(p => p.code === "P26")!.promo.history[0].method, /Sapphire/);
});
