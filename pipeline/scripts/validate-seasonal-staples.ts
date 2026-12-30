/** Independent raw-list cross-check of the replay. Uses the existing Staples dictionary. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { CardStaplesData, DeckCardIndexData, DeckSightingsData } from "@gatcg/shared";
import type { computeSeasonalStaples } from "../src/analysis/seasonalStaples.js";

async function read<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(new URL("../../data/analysis/" + name + ".json", import.meta.url), "utf8"));
}
const report = await read<ReturnType<typeof computeSeasonalStaples>>("seasonal-staples");
const index = await read<DeckCardIndexData>("deck-card-index");
const { sightings } = await read<DeckSightingsData>("deck-sightings");
const { cards } = await read<CardStaplesData>("card-staples");
const dictionary = new Map(cards.map(c => [c.name, c]));
const byId = new Map(index.decks.map(d => [d.deckId, d]));
const standard = sightings.filter(o => o.format === "standard" && o.seasonId !== null &&
  Date.parse(o.eventDate) <= Date.parse(report.generatedAt) && byId.get(o.deckId)?.main.length);
assert.equal(standard.length, report.decks);
const champions = report.cohorts.filter(c => c.scope === "champion");
assert.deepEqual(new Set(champions.map(c => c.value)), new Set(standard.flatMap(o => o.championName ? [o.championName] : [])));
for (const c of champions) {
  assert.equal(c.decks, standard.filter(o => o.championName === c.value && o.seasonId === c.seasonId).length);
}

let checked = 0;
for (const name of ["Merlin, Kingslayer", "Silvie, Slime Sovereign"]) {
  const champion = name.split(",")[0];
  const matches = standard.filter(o => {
    if (o.championName !== champion) return false;
    const material = byId.get(o.deckId)!.material.map(([i]) => dictionary.get(index.cardNames[i]));
    const fire = material.some(c => c?.championLevel === 0 && c.elements.includes("FIRE"));
    const line = material.filter(c => c?.championLevel && c.name.startsWith(champion + ","));
    line.sort((a,b) => b!.championLevel! - a!.championLevel! || (a!.name < b!.name ? -1 : 1));
    return fire && line[0]?.name === name;
  });
  assert.ok(matches.length);
  for (const season of new Set(matches.map(o => o.seasonId))) {
    const group = report.cohorts.find(c => c.scope === "printingElement" && c.value === name && c.element === "FIRE" && c.seasonId === season);
    assert.ok(group);
    const lists = matches.filter(o => o.seasonId === season);
    assert.equal(group.decks, lists.length);
    for (const section of ["main", "material"] as const) {
      const observed = new Set(lists.flatMap(o => byId.get(o.deckId)![section].map(([i]) => i)
        .filter(i => (report.cards[i].release ?? "") <= o.eventDate.slice(0, 10))));
      assert.deepEqual(new Set(group[section].filter(r => r[1]).map(r => r[0])), observed);
      for (const [i, count, eligible, copies] of group[section]) {
        const pool: typeof lists = lists.filter(o => (report.cards[i].release ?? "") <= o.eventDate.slice(0, 10));
        const quantities: number[] = pool.map(o => byId.get(o.deckId)![section].reduce((n,[id,q]) => id === i ? n + q : n, 0));
        assert.deepEqual([count, eligible, copies], [quantities.filter(Boolean).length, pool.length, quantities.reduce((a,b) => a+b, 0)]);
        checked++;
      }
    }
  }
}
console.log("Verified", champions.length, "Champion seasons and", checked, "Merlin/Silvie card rows");
