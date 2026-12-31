import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { decodeCardLines, type ArchetypeTaxonomyData, type DeckCardIndexData, type DeckSightingsData } from "@gatcg/shared";
import { replay, type Report, type Row } from "../src/analysis/buildReplay.js";
import type { computeSeasonalStaples } from "../src/analysis/seasonalStaples.js";

export async function loadReplay(directory?: string) {
  async function read<T>(name: string): Promise<T> {
    return JSON.parse(await readFile(directory ? resolve(directory,name+".json") : new URL("../../data/analysis/" + name + ".json", import.meta.url), "utf8"));
  }
  const report = await read<Report & { candidateDeckIds?: Record<string, string[]> }>("build-consolidation");
  const clusters = report.candidateDeckIds
    ? report.builds.map(({id}) => ({id,deckIds:report.candidateDeckIds![id],deckCount:report.candidateDeckIds![id].length}))
    : (await read<ArchetypeTaxonomyData>("archetype-taxonomy")).clusters;
  const { sightings } = await read<DeckSightingsData>("deck-sightings");
  const { decks, cardNames } = await read<DeckCardIndexData>("deck-card-index");
  const { cards, cohorts, criteria } = await read<ReturnType<typeof computeSeasonalStaples>>("seasonal-staples");
  assert.deepEqual(cards.map(c => c.name),cardNames);
  const index = new Map(cardNames.map((n,i) => [n,i]));
  const byId = new Map(decks.map(d => [d.deckId,d]));
  const standard = new Map(sightings.filter(o => o.format === "standard" && o.seasonId !== null &&
    Date.parse(o.eventDate) <= Date.parse(report.generatedAt)).map(o => [o.deckId,o]));
  const builds = new Map(report.builds.map(b => [b.id,b]));
  const rows = new Map<string,Row[]>(), staples = new Map<string,Set<number>>();
  const levels = new Map((await read<{contexts:{build?:string;level?:number}[]}>("seasonal-evidence")).contexts
    .filter(c => c.build).map(c => [c.build,c.level]));
  for (const c of clusters) {
    const b = builds.get(c.id)!;
    const lists = c.deckIds.flatMap(id => {
      const o = standard.get(id), d = byId.get(id);
      if (!o || !d?.main.length) return [];
      const day = o.eventDate.slice(0,10);
      const section = (lines: typeof d.main) => decodeCardLines(lines,cardNames)
        .map(({name,quantity}) => [index.get(name)!,quantity] as const)
        .filter(([i,q]) => q > 0 && day >= (cards[i].release ?? ""));
      const main = new Map(section(d.main));
      const present = new Set([...main.keys(),...section(d.material).map(([i]) => i)]);
      return [{id,day,player:o.player,season:o.seasonId!,event:o.eventId,main,present}];
    });
    assert.equal(lists.length,b.decks,c.id);
    rows.set(c.id,lists);
    const broad = new Set<number>();
    for (const g of cohorts) {
      if (!b.seasons[g.seasonId] || !(g.scope === "overall" ||
        (g.scope === "level" && g.value === String(levels.get(c.id))) ||
        (g.scope === "element" && g.value === b.element))) continue;
      for (const r of g.main) if (r[5] >= criteria.persistentSeasons) broad.add(r[0]);
    }
    staples.set(c.id,broad);
  }
  assert.equal(rows.size,builds.size);
  const result = replay(report,rows,cards,staples);

  return { report, clusters, rows, cards, result };
}
