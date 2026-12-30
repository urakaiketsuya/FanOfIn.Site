/** Render a review snapshot without modifying the published taxonomy. */
import { readFile, writeFile } from "node:fs/promises";
import type { computeConsolidation } from "../src/analysis/consolidation.js";

const root = new URL("../../", import.meta.url);
const data: ReturnType<typeof computeConsolidation> = JSON.parse(
  await readFile(new URL("data/analysis/build-consolidation.json", root), "utf8"));
const { builds, groups, pairs } = data;
const byId = new Map(builds.map(b => [b.id,b]));
const assigned = new Map(groups.flatMap((g,i) => g.map(id => [id,i+1] as const)));
const established = builds.filter(b => b.confidence === "established").length;
const reduction = groups.reduce((n,g) => n + Math.max(0,g.filter(id => byId.get(id)!.confidence === "established").length - 1),0);
const pct = (n: number) => (n * 100).toFixed(1) + "%";
const name = (id: string) => byId.get(id)!.name.replaceAll("|","\\|");
const rows = [
  "# Build consolidation review",
  "",
  "Standard · " + data.generatedAt.slice(0,10) + " · " + builds.length + " builds · " + pairs.length + " same-Champion comparisons",
  "",
  "Review only. Accepting all " + groups.length + " groups would reduce the catalog to " +
    (builds.length - assigned.size + groups.length) + " entries and the established view from " +
    established + " to " + (established - reduction) + " if each group retains its strongest confidence.",
  "",
  "## Proposed groups",
  "",
  "Every pair must qualify. The table shows the lowest adjusted similarity in each group. Evolution means at least one pair peaked in different seasons with little overlap. Keep its historical variants visible. A dagger marks an emerging build.",
  "",
  "| Group | Champion | Builds and Standard appearances | Minimum similarity | Review |",
  "| --- | --- | --- | --- | --- |",
];
for (const [i,g] of groups.entries()) {
  const comparisons = pairs.filter(p => g.includes(p.left) && g.includes(p.right));
  const names = g.map(id => {
    const b = byId.get(id)!;
    return name(id).replace(b.champion + " — ", "") + (b.confidence === "emerging" ? " †" : "") + " (" + b.decks + ")";
  });
  rows.push("| " + [i+1,byId.get(g[0])!.champion,names.join("<br>"),pct(Math.min(...comparisons.map(p => p.adjusted))),
    comparisons.some(p => p.decision === "succession") ? "Evolution" : "Coexisting variants"].join(" | ") + " |");
}
rows.push("", "## Pair evidence", "",
  "A dash in Group means another proposed grouping would introduce an unqualified pair. Similarity uses average main-deck copies. Season overlap is the shared share of each build’s seasonal distribution. The example package shows joint adoption in the two builds, in order. See the [full report](../data/analysis/build-consolidation.json) for all packages and nonqualifying pairs.",
  "", "| Group | Pair | Review | Raw → adjusted | Season overlap | Shared events | Example package and adoption |",
  "| --- | --- | --- | --- | --- | --- | --- |");
function group(a: string,b: string) {
  return assigned.get(a) === assigned.get(b) ? assigned.get(a) : undefined;
}
for (const p of pairs.filter(p => ["merge","succession"].includes(p.decision))
  .sort((a,b) => (group(a.left,a.right) ?? Infinity) - (group(b.left,b.right) ?? Infinity))) {
  const core = [...p.cores].sort((a,b) => b.cards.length - a.cards.length || Math.min(b.left,b.right) - Math.min(a.left,a.right))[0];
  rows.push("| " + [group(p.left,p.right) ?? "—",name(p.left)+"<br>"+name(p.right),p.decision,
    pct(p.raw)+" → "+pct(p.adjusted),pct(p.overlap),p.sharedEvents,
    core.cards.join(" + ")+"<br>"+pct(core.left)+" / "+pct(core.right)].join(" | ") + " |");
}
rows.push("", "## Build inventory", "",
  "Historical flags require a currently banned card in at least 70% of the last supported season and no sightings in the latest season. Other card warnings indicate past reliance only. Unassigned builds remain separate pending review. See [calculation details](CALCULATIONS.md#candidate-consolidation-report).",
  "", "| ID | Build | Standard decks | Supported seasons | Group or status | Card warnings |",
  "| --- | --- | --- | --- | --- | --- |");
for (const b of [...builds].sort((a,b) => a.champion.localeCompare(b.champion) || b.decks-a.decks)) {
  rows.push("| " + [b.id,name(b.id),b.decks,b.supported.join(", ") || "—",
    assigned.get(b.id) ?? (b.historical ? "Historical review" : !b.printing ? "Check context" : !b.supported.length ? "Sparse" : "Unassigned"),
    b.blocked.join(", ") || "—"].join(" | ") + " |");
}
await writeFile(new URL("docs/BUILD_CONSOLIDATION.md",root),rows.join("\n")+"\n");
