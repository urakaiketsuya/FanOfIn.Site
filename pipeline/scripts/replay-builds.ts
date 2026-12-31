import { membershipReport } from "./membership-report.js";
import { membership } from "../src/analysis/membershipReplay.js";
/** Read-only shadow analysis. Run from the repository root with node --import tsx pipeline/scripts/replay-builds.ts. */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { decodeCardLines, type ArchetypeTaxonomyData, type DeckCardIndexData, type DeckSightingsData } from "@gatcg/shared";
import { replay, type Report, type Row } from "../src/analysis/buildReplay.js";
import type { computeSeasonalStaples } from "../src/analysis/seasonalStaples.js";

async function read<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(process.env.REPLAY_ANALYSIS_DIR ? resolve(process.env.REPLAY_ANALYSIS_DIR,name+".json") : new URL("../../data/analysis/" + name + ".json", import.meta.url), "utf8"));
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

// Frozen manual review, keyed by membership rather than the report's display order.
// Never supplied to the scorer. A changed catalog must surface missing cases.
const original = [
  ["11bse2z zwvyrd","all"], ["72wgxs h2ttob","keep"], ["1dqf0hl 4kaauv vkxs7e","split vkxs7e"],
  ["1du7lgw 4l6gz0 6g51xi pqxw54","all"], ["1urzysc obqsu7","keep"], ["10fa4gt 11rf3yu 6u1nco","keep"],
  ["17p29c0 eadmf7 txhuxc","all"], ["98sn27 x2a0il","all"], ["17aemf4 1egrq8k","keep"],
  ["1lpfm3r himcq0","all"], ["19h1w8z 1l3a0tb 1mb6d7u grpxrm","1mb6d7u grpxrm"],
  ["1k7dgyd fnmnx9 o52jb7","all"], ["11rtwz6 cobs7w","all"], ["18z8aa1 cbqvw4","keep"],
  ["3nno6k rf669v","keep"], ["1itaadx 1pxurjv","keep"], ["e7lu14 hnn8lf","keep"],
  ["1f4pj19 sirzpy","all"], ["1kgurpl 8lhdee","all"], ["1p20wie pmq3vu","keep"],
  ["1v45d6g 1vr12k3","all"], ["1ff9ke9 y58r4y","keep"],
];
const refreshed = [
  ["1f7gr44 e0ums8","redistribute 1f7gr44"],
  ["17v1ept 1o5qmyg","all"], ["2wu9wb ecyfx","all"], ["1y28904 f6upgi","all"],
  ["18cqwza qewruj","all"], ["1e9vmwz 5dawg7","all"], ["1f4pj19 i0h19q","all"],
  ["10d58pi 1p20wie","keep"], ["1kgurpl 1vc4r48","all"],
];
const cases = [...original,...refreshed];
const key = (ids:string[]) => [...ids].sort().join(" ");
const first = report.generatedAt === "2026-12-06T15:52:20.198Z";
const second = report.generatedAt === "2026-12-23T17:07:23.613Z";
const required = first ? original : refreshed;
const missing = required.filter(([ids]) => !result.groups.some(x => key(x.group) === key(ids.split(" ")))).map(([ids]) => ids);
if (!process.argv.includes("--current")) {
  assert.deepEqual(missing,[],"Reviewed membership changed. Use --current to report unmatched groups explicitly.");
}
const results = result.groups.map((g,index) => {
  const match = cases.find(([ids]) => key(g.group) === key(ids.split(" ")));
  const expected = match?.[1] ?? "unreviewed";
  const round = !match ? "new" : original.includes(match) ? (first ? "original" : "carryover") : "refreshed";
  const {group,merges,splits} = g;
  const actual = [
    ...merges.map(m => m.length === group.length ? "all" : key(m)),
    ...splits.map(s => "split " + s.source),
    ...g.moves.map(m => "redistribute " + m.source),
  ].join(", ") || "keep";
  const held = [...splits,...g.moves].reduce((n,s) => n+s.held,0);
  for (const m of g.moves) {
    assert.deepEqual(new Set(m.votes.map(v => v.deck)),new Set(rows.get(m.source)!.map(r => r.id)));
    assert.equal(m.retain+m.move+m.held,rows.get(m.source)!.length);
    assert.ok(group.includes(m.target) && m.target !== m.source);
  }
  for (const s of splits) {
    const source = new Set(rows.get(s.source)!.map(r => r.id));
    assert.equal(new Set(s.assignments.map(a => a.deck)).size,s.assignments.length);
    assert.equal(s.assignments.length+s.held,source.size);
    assert.ok(s.assignments.every(a => source.has(a.deck) && (a.target === s.left || a.target === s.right)));
  }
  const status = expected === "unreviewed" ? "unreviewed" : expected !== actual ? "differs" : held ? "partial" : "matches";
  return {number:index+1,round,expected,actual,status,held,g};
});
const removed = result.groups.reduce((sum,g) => sum + g.merges.reduce((n,m) => n+m.length-1,0) +
  g.splits.filter(s => !s.held).length,0);
// Conservative intersection, evaluated only after scoring. Preserve even partial
// merges where every included member belongs to a reviewed merge.
const agreed = results.reduce((sum,{expected,g}) => sum + g.merges.reduce((n,m) =>
  n + (expected === "all" || m.every(id => expected.split(" ").includes(id)) ? m.length-1 : 0),0),0);
// Snapshot regressions below are deliberately downstream of all decisions.
// A match means the shape of the proposal agrees, not that every deck was labeled.
if (first || second) {
  assert.equal(rows.size,first ? 330 : 360);
  assert.equal(result.pairs.length,first ? 3940 : 4468);
  assert.equal(results.length,first ? 22 : 23);
  assert.equal(results.filter(r => r.round === "carryover").length,first ? 0 : 14);
  assert.equal(results.filter(r => r.round === "new").length,0);
  assert.deepEqual(results.filter(r => r.status === "differs").map(r => key(r.g.group)).sort(),
    ["11rtwz6 cobs7w","1du7lgw 4l6gz0 6g51xi pqxw54"]);
  assert.deepEqual(result.groups.flatMap(g => g.splits.map(s => [
    s.source,s.assignments.filter(a => a.target === "1dqf0hl").length,
    s.assignments.filter(a => a.target === "4kaauv").length,s.held,
  ])),[["vkxs7e",first ? 39 : 40,50,1]]);
  assert.deepEqual(result.groups.flatMap(g => g.moves.map(m => [
    m.source,m.target,m.retain,m.move,m.hybrid,m.neither,
  ])),first ? [] : [["1f7gr44","e0ums8",301,352,52,2]]);
  assert.equal(removed,first ? 13 : 14);
  assert.equal(agreed,removed);
}
const pct = (x:number) => Math.round(x*1000)/10 + "%";
const name = (id:string) => builds.get(id)!.name;
if (process.argv.includes("--membership")) {
  membershipReport(report,membership(report,result,rows,cards),results,new Map(clusters.map(c=>[c.id,c.deckCount])));
} else if (process.argv.includes("--json")) {
  console.log(JSON.stringify({ ...result, generatedAt:report.generatedAt, builds:rows.size, missing, validation:results.map(({g,...r}) => r),removed,agreed }));
} else {
  console.log("# Build consolidation replay\n");
  console.log("Standard through " + report.generatedAt.slice(0,10) + ". " + rows.size + " builds, " +
    result.pairs.length + " same-champion pairs. No changes to published assignments.\n");
  console.log("The simulation removes " + removed + " entries, leaving " + (rows.size-removed) +
    ". A split with unresolved decks retains its original entry.\n");
  console.log("Restricting merges to those also supported by the manual review removes " + agreed +
    " entries, leaving " + (rows.size-agreed) + ". Keep disputed pairs separate pending review.\n");
  console.log("The reviewed groups informed package selection. This measures agreement on those examples, not independent accuracy. " +
    "See [the method](CALCULATIONS.md#build-consolidation-replay) and [original build labels](BUILD_CONSOLIDATION.md).\n");
  if (missing.length) console.log("Missing required groups (membership changed or absent) — " + missing.join(", ") + ". New groups are unreviewed.\n");
  console.log("Partial means the recommended split or redistribution agrees but some lists remain unresolved. Carryovers reuse historical labels.\n");
  console.log("All means one combined build. Keep means no merge. Listed IDs indicate just the builds to merge, or the source of a split. See the ID key below.\n");
  console.log("| Group | Round | Champion | Reviewed | Replay | Agreement |\n|---|---|---|---|---|---|");
  for (const r of results) console.log("|",r.number,"|",r.round,"|",builds.get(r.g.group[0])!.champion,"|",r.expected,"|",r.actual,"|",r.status,"|");
  console.log("\n## Build ID key\n\n| Group | ID | Current build | Standard appearances |\n|---|---|---|---|");
  for (const {number,g} of results) for (const id of g.group) console.log("|",number,"|",id,"|",name(id),"|",rows.get(id)!.length,"|");
  console.log("\n## Pair evidence\n\nScores compare the original adjusted similarity with the release-adjusted replay. Package percentages give joint inclusion in the two builds in table order. A hold means no shared supported season.\n");
  console.log("| Group | Build IDs | Score | Decision | Package evidence |\n|---|---|---|---|---|");
  for (const {number,g} of results) for (const e of g.edges) {
    const reasons = e.signals.flatMap(s => s.gaps.map(t => s.names.join(" + ") + " S" + t.season + " " +
      pct(t.left) + " / " + pct(t.right) + " (" + t.nLeft + " / " + t.nRight + " lists)"));
    for (const t of e.converged) {
      const later = t.later!;
      reasons.push(t.names.join(" + ") + " converged in S" + later.seasons.join(", ") + " at " +
        pct(later.left) + " / " + pct(later.right) + " (" + later.nLeft + " / " + later.nRight + " lists)");
    }
    for (const t of e.roles) reasons.push(t.from + " → " + t.to + " S" + t.season + " (before pooling " + pct(e.initial) + ")");
    console.log("|",number,"|",e.left,e.right,"|",pct(e.previousScore),"→",pct(e.adjusted),"|",e.decision,"|",reasons.join("<br>") || "—","|");
  }
  for (const {g} of results) for (const m of g.moves) {
    console.log("\n## Mixed build — " + name(m.source) + "\n");
    console.log("- Retain",m.retain,"with",m.own.join(" + "));
    console.log("- Move",m.move,"with",m.other.join(" + "),"to",name(m.target));
    console.log("- Hold",m.held,"including",m.hybrid,"hybrids and",m.neither,"with neither package");
  }
  for (const {g} of results) for (const s of g.splits) {
    console.log("\n## Split candidate — " + name(s.source) + "\n");
    console.log("Using " + s.names.join(" + ") + " where both comparison builds show a supported gap.\n");
    for (const id of [s.left,s.right]) console.log("-",name(id),"—",s.assignments.filter(a => a.target === id).length);
    console.log("- Unresolved —",s.held);
  }
  console.log("\n## Additional pairs for review\n\nThese pairs fall outside the original groups and do not count toward the simulated reduction.\n");
  console.log("| Left | Right | Prior decision | Replay similarity |\n|---|---|---|---|");
  for (const e of result.outside) console.log("|",name(e.left),"|",name(e.right),"|",e.prior,"|",pct(e.adjusted),"|");
}
