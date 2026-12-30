import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { taxonomyScenario } from "./fixtures/taxonomyScenario.js";
import { computeArchetypeTaxonomy } from "./archetypeTaxonomy.js";

test("taxonomy stages preserve complete pre-refactor output and ignore sideboards", () => {
  const expected = JSON.parse(readFileSync(new URL("./fixtures/taxonomyExpected.json", import.meta.url), "utf8"));
  const f = taxonomyScenario();
  const { generatedAt, reviewedRelationships, ...actual } = computeArchetypeTaxonomy(f.bundles, f.ctx, f.sightings, f.prices);
  assert.ok(generatedAt);
  assert.equal(reviewedRelationships?.length, 6);
  assert.ok(reviewedRelationships?.every(r => r.families.length === 0));
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected);
  for (const bundle of f.bundles) if (Array.isArray(bundle.decklists)) for (const entry of bundle.decklists) entry.decklist.sideboard = [];
  const { generatedAt: ignored, reviewedRelationships: withoutSideboardRelationships, ...withoutSideboards } = computeArchetypeTaxonomy(f.bundles, f.ctx, f.sightings, f.prices);
  assert.deepEqual(JSON.parse(JSON.stringify(withoutSideboards)), expected);
  assert.deepEqual(withoutSideboardRelationships, reviewedRelationships);
});

test("named Spirit alters share the base build, material counts and route without changing submitted prints", () => {
  const { bundles, ctx, sightings, prices } = taxonomyScenario();
  const water = ["Spirit of Water", "Miao, Spirit of Water", "Minthe, Spirit of Water", "Sabrina, Spirit of Water"];
  const serene = "Spirit of Serene Water";
  for (const name of [...water, serene]) {
    ctx.cardIndex.set(name, {
      ...ctx.cardIndex.get("Spirit")!, name, types: ["CHAMPION"], level: 0, elements: ["WATER"],
      effect: name === serene ? "Glimpse 6. Draw six cards." :
        name === water[1] ? "**On Enter**: Draw seven  cards." : "**On Enter:** Draw seven cards.",
    });
  }
  for (const bundle of bundles) {
    if (!Array.isArray(bundle.decklists)) throw new Error("missing fixture lists");
    for (const { player, decklist } of bundle.decklists) {
      decklist.material[1].card = player <= 6 ? water[player % water.length] : serene;
    }
  }
  const input = JSON.stringify(bundles);
  const data = computeArchetypeTaxonomy(bundles, ctx, sightings, prices);
  assert.equal(JSON.stringify(bundles), input);
  const build = data.clusters.find(c => c.deckIds.includes("1:1"))!;
  assert.equal(build.deckCount, 12);
  assert.deepEqual(build.materialDeckAverageCards.filter(c => c.name.includes("Spirit")), [{ name: water[0], quantity: 1 }]);
  const route = data.materialArchetypes.find(r => r.id === build.materialArchetypeId)!;
  assert.deepEqual(route.spiritBreakdown, [{ name: water[0], deckCount: 12, playerCount: 6 }]);
  assert.ok(data.clusters.some(c => c.materialDeckAverageCards.some(a => a.name === serene)));
});
