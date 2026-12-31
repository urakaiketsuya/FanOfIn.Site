/** Independent raw-list cross-check of the replay. Uses the existing Staples dictionary. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { computeSeasonalEvidence } from "../src/analysis/seasonalEvidence.js";
import type { ArchetypeTaxonomyData, CardStaplesData, DeckCardIndexData, DeckSightingsData } from "@gatcg/shared";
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

const evidence = await read<ReturnType<typeof computeSeasonalEvidence>>("seasonal-evidence");
const taxonomy = await read<ArchetypeTaxonomyData>("archetype-taxonomy");
assert.deepEqual(evidence.cards, report.cards);
assert.equal(evidence.generatedAt, report.generatedAt);
assert.deepEqual(new Set(evidence.contexts.map(c => c.champion)), new Set(champions.map(c => c.value)));
const { candidateDeckIds } = await read<{ candidateDeckIds?: Record<string, string[]> }>("build-consolidation");
const membership = new Map(candidateDeckIds
  ? Object.entries(candidateDeckIds).map(([id, decks]) => [id, new Set(decks)] as const)
  : taxonomy.clusters.map(c => [c.id, new Set(c.deckIds)] as const));
let verified = 0;
let checked = 0;
for (const [name, element] of [
  ["Merlin, Kingslayer", "FIRE"], ["Silvie, Slime Sovereign", "FIRE"], ["Silvie, Slime Sovereign", "NORM"],
]) {
  const champion = name.split(",")[0];
  const matches = standard.filter(o => {
    if (o.championName !== champion) return false;
    const material = byId.get(o.deckId)!.material.map(([i]) => dictionary.get(index.cardNames[i]));
    const spirit = material.some(c => c?.championLevel === 0 && c.elements.includes(element));
    const line = material.filter(c => c?.championLevel && c.name.startsWith(champion + ","));
    line.sort((a,b) => b!.championLevel! - a!.championLevel! || (a!.name < b!.name ? -1 : 1));
    return spirit && line[0]?.name === name;
  });
  assert.ok(matches.length);
  for (const season of new Set(matches.map(o => o.seasonId))) {
    const group = report.cohorts.find(c => c.scope === "printingElement" && c.value === name && c.element === element && c.seasonId === season);
    assert.ok(group);
    const lists = matches.filter(o => o.seasonId === season);
    assert.equal(group.decks, lists.length);
    const rows = lists.map(o => {
      const deck = byId.get(o.deckId)!;
      const present = new Set([...deck.main, ...deck.material].filter(([,q]) => q > 0).map(([i]) => i));
      return { o, present };
    });
    const contexts = evidence.contexts.filter(c => c.printing === name && c.element === element && c.level === 3);
    const parent = contexts.find(c => !c.build)?.history.find(h => h.seasonId === season);
    assert.ok(parent);
    assert.equal(parent.local.decks, rows.length);
    for (const c of contexts) {
      const h = c.history.find(entry => entry.seasonId === season);
      if (!h) continue;
      const assigned = c.build ? membership.get(c.build) : undefined;
      const local = rows.filter(r => !assigned || assigned.has(r.o.deckId));
      const peers = rows.filter(r => assigned && !assigned.has(r.o.deckId));
      assert.equal(h.local.decks, local.length);
      if (assigned) assert.equal(h.peers.decks, peers.length);
      function verify(ids: number[], result: (number | null)[]) {
        const release = ids.map(id => report.cards[id].release ?? "").sort().at(-1)!;
        function totals(source: typeof rows) {
          const eligible = source.filter(r => r.o.eventDate.slice(0,10) >= release);
          return [eligible.filter(r => ids.every(id => r.present.has(id))).length, eligible.length];
        }
        const [n, total] = totals(local);
        assert.deepEqual(result.slice(0,2), [n,total]);
        if (assigned) {
          const [other, population] = totals(peers);
          assert.deepEqual(result.slice(2,4), [other,population]);
          if (result[4] !== null) assert.ok(Math.abs(result[4] - 100 * (n / total - other / population)) <= 0.050001);
        }
        verified++;
      }
      for (const [i,...result] of h.singles) verify([i!], result);
      c.tracked.forEach((ids,i) => verify(ids, h.packages[i]));
    }
    if (element !== "FIRE") continue;
    const pairs = champion === "Merlin"
      ? [["Three of Hearts", "Cheshire Cat, Impish Grin"], ["Flared Iridescence", "Topsy Decree"]]
      : [["Red Slime", "Escape the Wreckage"], ["Baby Silver Slime", "Undeniable Truth"]];
    const ids = pairs.flat().map(n => index.cardNames.indexOf(n));
    assert.ok(ids.every(i => i >= 0));
    console.log(name, season, "both packages", rows.filter(r => ids.every(i => r.present.has(i))).length, "/", rows.length);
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
console.log("Verified", verified, "seasonal evidence rows");
