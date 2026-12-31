/** Verify the published review independently of the proposal generator. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import type { ArchetypeTaxonomyData, DeckCardIndexData, DeckSightingsData } from "@gatcg/shared";
import type { computeConsolidation } from "../src/analysis/consolidation.js";

async function read<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(new URL("../../data/analysis/" + name + ".json", import.meta.url), "utf8"));
}
const report = await read<ReturnType<typeof computeConsolidation> & { candidateDeckIds?: Record<string,string[]> }>("build-consolidation");
const clusters = report.candidateDeckIds
  ? report.builds.map(b => ({ id: b.id, championName: b.champion, deckIds: report.candidateDeckIds![b.id] }))
  : (await read<ArchetypeTaxonomyData>("archetype-taxonomy")).clusters;
const { sightings } = await read<DeckSightingsData>("deck-sightings");
const { decks, cardNames } = await read<DeckCardIndexData>("deck-card-index");
const { cards } = await read<{ cards: {name:string;release:string|null}[] }>("seasonal-staples");
assert.deepEqual(cards.map(c => c.name), cardNames);
const byId = new Map(decks.map(d => [d.deckId,d]));
const standard = new Map(sightings.filter(o => o.championName && o.format === "standard" && o.seasonId !== null &&
  Date.parse(o.eventDate) <= Date.parse(report.generatedAt) && byId.get(o.deckId)?.main.length).map(o => [o.deckId,o]));
const profiles = new Map(report.builds.map(b => [b.id,b]));
assert.equal(report.builds.length, clusters.length);
assert.deepEqual(new Set(profiles.keys()), new Set(clusters.map(c => c.id)));
const key = (a: string,b: string) => [a,b].sort().join("/");
const pairs = new Map(report.pairs.map(p => [key(p.left,p.right),p]));
assert.equal(pairs.size,report.pairs.length);
const expected = clusters.flatMap((a,i) => clusters.slice(i+1).filter(b => a.championName === b.championName).map(b => key(a.id,b.id)));
assert.deepEqual(new Set(pairs.keys()),new Set(expected));
assert.equal(new Set(report.groups.flat()).size, report.groups.flat().length);
for (const group of report.groups) for (const a of group) for (const b of group) {
  if (a !== b) assert.ok(["merge","succession"].includes(pairs.get(key(a,b))!.decision));
}

const focus = new Map(clusters.filter(c => ["Merlin","Silvie"].includes(c.championName)).map(c => {
  const rows = c.deckIds.filter(id => standard.has(id)).map(id => {
    const deck = byId.get(id)!, o = standard.get(id)!;
    const day = o.eventDate.slice(0,10);
    const present = new Set([...deck.main,...deck.material].filter(([,q]) => q > 0).map(([i]) => cardNames[i]));
    return { day, present, event: o.eventId, season: o.seasonId! };
  });
  assert.equal(rows.length, profiles.get(c.id)!.decks);
  return [c.id,rows];
}));
const release = new Map(cards.map(c => [c.name,c.release ?? ""]));
let checks = 0;
for (const p of report.pairs) {
  const left = focus.get(p.left), right = focus.get(p.right);
  if (!left || !right) continue;
  const events = new Set(left.map(r => r.event));
  assert.equal(p.sharedEvents,new Set(right.filter(r => events.has(r.event)).map(r => r.event)).size);
  const seasons = new Set(left.concat(right).map(r => r.season));
  let common = 0;
  for (const s of seasons) common += Math.min(left.filter(r => r.season === s).length / left.length, right.filter(r => r.season === s).length / right.length);
  assert.ok(Math.abs(p.overlap - common) <= 0.000501);
  for (const pkg of p.cores) {
    const start = pkg.cards.map(n => release.get(n)!).sort().at(-1)!;
    for (const side of ["left","right"] as const) {
      const eligible = focus.get(p[side])!.filter(r => r.day >= start);
      const count = eligible.filter(r => pkg.cards.every(n => r.present.has(n))).length;
      assert.ok(Math.abs(count / eligible.length - pkg[side]) <= 0.000501);
      checks++;
    }
  }
  if (["merge","succession"].includes(p.decision)) {
    assert.ok(p.cores.length && p.samePath && p.sameParent && !p.separation.length);
    console.log(p.left,p.right,p.decision,p.adjusted,p.overlap,p.sharedEvents);
  }
}
console.log(report.builds.length,"builds",pairs.size,"pairs",focus.size,"focus builds",checks,"package rates verified");

// Regression controls apply only to the reviewed snapshot. New seasons can change the conclusions.
if (report.generatedAt === "2026-12-06T15:52:20.198Z") {
  for (const ids of [["1dqf0hl","4kaauv","vkxs7e"],["6g51xi","1du7lgw","pqxw54","4l6gz0"]]) {
    assert.ok(report.groups.some(group => group.length === ids.length && ids.every(id => group.includes(id))));
  }
  assert.equal(pairs.get(key("1oi8ut8","1lmkh5z"))!.decision,"distinct-package");
  assert.equal(pairs.get(key("1dqf0hl","1jx3dm1"))!.decision,"historical");
  assert.equal(pairs.get(key("1o5qmyg","765ivh"))!.decision,"different-path");
  assert.equal(pairs.get(key("6g51xi","1du7lgw"))!.decision,"succession");
  assert.equal(pairs.get(key("1dqf0hl","4kaauv"))!.decision,"merge");
  assert.equal(profiles.get("1dqf0hl")!.historical,false);
}
