import type { ArchetypeTaxonomyData } from "@gatcg/shared";
import type { membership } from "./membershipReplay.js";

type Snapshot = Pick<ArchetypeTaxonomyData, "aliases" | "secondaryPackages"> & {
  clusters: { id: string; deckIds: string[] }[];
};
type Simulation = ReturnType<typeof membership>;
type Replay = Pick<Simulation, "merges"> & {
  historical: Pick<Simulation["historical"][number], "left" | "right" | "checks">[];
  variants: Pick<Simulation["variants"][number], "source" | "family" | "check">[];
  ledger: Pick<Simulation["ledger"][number], "deck" | "from" | "to">[];
};
type Check = Simulation["variants"][number]["check"];
type Previous = { name: string; minimum30Days: number | null; worstMargin: number | null };

function monitor(name: string, family: string[], minimum: number, checks: Check[], merges: string[][], previous?: Previous) {
  const merged = merges.some(group => family.every(id => group.includes(id)));
  const windows = checks.flatMap(c => c.windows);
  const minimum30Days = checks.length ? Math.min(...checks.map(c => c.windows[1].n)) : null;
  const margins = windows.flatMap(w => w.mean === null ? [] : [w.mean]);
  const worstMargin = margins.length ? Math.max(...margins) : null;
  const warnings: string[] = [];
  if (!merged) warnings.push("Reviewed family no longer consolidated");
  if (!checks.length) warnings.push("Balanced evidence unavailable");
  else if (checks.some(c => !c.pass)) warnings.push("Balanced comparison failed");
  if (minimum30Days !== null && previous?.minimum30Days != null && minimum30Days < previous.minimum30Days)
    warnings.push("30-day support declined");
  if (minimum30Days !== null && minimum30Days < minimum) warnings.push("Below December reference support");
  return { name, family, merged, minimum30Days, worstMargin, checks, warnings,
    previous: previous ? { minimum30Days: previous.minimum30Days, worstMargin: previous.worstMargin } : null };
}

export function auditBuilds(before: Snapshot, after: Snapshot, candidates: Snapshot["clusters"], replay: Replay,
  previous: Previous[] = []) {
  const errors: string[] = [];
  function index(clusters: Snapshot["clusters"], label: string) {
    const map = new Map<string,string>();
    const builds = new Set<string>();
    for (const c of clusters) {
      if (builds.has(c.id)) errors.push(label + " duplicate build " + c.id);
      builds.add(c.id);
      for (const deck of c.deckIds) {
        if (map.has(deck)) errors.push(label + " duplicate appearance " + deck);
        map.set(deck, c.id);
      }
    }
    return map;
  }
  const old = index(before.clusters, "Previous");
  const current = index(after.clusters, "Published");
  const expected = index(candidates, "Candidate");
  const seen = new Set<string>();
  const standard = new Set<string>();
  let transfers = 0;
  for (const { deck, from, to } of replay.ledger) {
    if (seen.has(deck) || expected.get(deck) !== from) errors.push("Invalid replay source " + deck);
    seen.add(deck);
    standard.add(to);
    if (from !== to) transfers++;
    expected.set(deck, to);
  }
  // Excluded appearances never enter the replay and must keep their candidate.
  for (const [deck, to] of expected) if (current.get(deck) !== to)
    errors.push(deck + " expected " + to + ", published " + (current.get(deck) ?? "missing"));
  for (const deck of current.keys()) if (!expected.has(deck)) errors.push("Unexpected publication " + deck);
  if (old.size && !current.size) errors.push("Empty publication after a populated snapshot");

  const changes = [...old].flatMap(([deck, from]) => {
    const to = current.get(deck) ?? null;
    return from === to ? [] : [{ deck, from, to }];
  });
  const live = new Set(after.clusters.map(c => c.id));
  const lostRoutes = [...new Set([...before.clusters.map(c => c.id), ...Object.keys(before.aliases)])]
    .filter(id => !live.has(after.aliases[id] ?? id));
  const tags = (s: Snapshot, id: string) => (s.secondaryPackages?.[id] ?? []).map(p => [...p].sort().join(" + "));
  const lostTags = Object.keys(before.secondaryPackages ?? {}).flatMap(deck =>
    tags(before, deck).filter(p => !tags(after, deck).includes(p)).map(cards => ({ deck, cards })));

  const rai = ["11rtwz6", "cobs7w"];
  const silvie = ["6g51xi", "1du7lgw", "4l6gz0", "pqxw54", "1njlh2u"];
  const history = replay.historical.find(h => h.left !== h.right && rai.includes(h.left) && rai.includes(h.right));
  const variant = replay.variants.find(v => v.source === "1njlh2u" && v.family.includes("6g51xi"));
  const monitors = [
    monitor("Fire Rai", rai, 21, history?.checks.length === 2 ? history.checks : [], replay.merges, previous.find(p => p.name === "Fire Rai")),
    monitor("Fire Silvie", silvie, 20, variant ? [variant.check] : [], replay.merges, previous.find(p => p.name === "Fire Silvie")),
  ];
  const removed = changes.filter(c => !c.to).length;
  const added = [...current.keys()].filter(id => !old.has(id)).length;
  const review = changes.length + lostRoutes.length + lostTags.length + monitors.flatMap(m => m.warnings).length;
  return { status: errors.length ? "failed" : review ? "review" : "clear",
    counts: { builds: standard.size, standard: seen.size, excluded: expected.size - seen.size, transfers,
      added, reassigned: changes.length - removed, removed }, changes, lostRoutes, lostTags, monitors, errors };
}

export function auditSummary(audit: ReturnType<typeof auditBuilds>) {
  const c = audit.counts;
  return [
    "## Build consolidation audit · " + audit.status,
    c.builds + " Standard builds · " + c.standard + " appearances · " + c.excluded + " excluded · " + c.transfers + " replay transfers",
    "", "Since the previous publication · " + c.added + " newly classified · " + c.reassigned + " reassigned · " + c.removed + " missing",
    audit.lostRoutes.length + " lost routes · " + audit.lostTags.length + " lost package tags · " + audit.errors.length + " integrity errors",
    "", ...audit.monitors.map(m => "- " + m.name + " · minimum 30-day sample " + (m.minimum30Days ?? "unavailable") +
      " · largest mean margin " + (m.worstMargin === null ? "unavailable" : m.worstMargin.toFixed(4)) +
      (m.previous ? " (previous " + (m.previous.minimum30Days ?? "n/a") + " and " + (m.previous.worstMargin?.toFixed(4) ?? "n/a") + ")" : "") +
      " · " + (m.warnings.join(", ") || "supported")),
    "", ...audit.changes.slice(0,10).map(c => "- " + c.deck + " · " + c.from + " → " + (c.to ?? "missing")),
    ...audit.errors.slice(0,10).map(e => "- " + e),
    "", "Full report in `data/analysis/build-membership-audit.json`.", "",
  ].join("\n");
}
