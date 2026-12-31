import assert from "node:assert/strict";
import type { ArchetypeTaxonomyData, DeckCardIndexEntry } from "@gatcg/shared";
import { replay, type Report, type Row } from "./buildReplay.js";
import { membership } from "./membershipReplay.js";
import type { computeSeasonalStaples, SeasonalList } from "./seasonalStaples.js";
import type { computeSeasonalEvidence } from "./seasonalEvidence.js";

export function classifyMembership(candidates: ArchetypeTaxonomyData, report: Report,
  decks: DeckCardIndexEntry[], lists: SeasonalList[], staples: ReturnType<typeof computeSeasonalStaples>,
  evidence: ReturnType<typeof computeSeasonalEvidence>) {
  const { cards, cohorts, criteria } = staples;
  const byDeck = new Map(decks.map(d => [d.deckId, d]));
  const observations = new Map(lists.map(l => [l.sighting.deckId, l]));
  const profiles = new Map(report.builds.map(b => [b.id, b]));
  const levels = new Map(evidence.contexts.filter(c => c.build).map(c => [c.build, c.level]));
  const rows = new Map<string, Row[]>(), broad = new Map<string, Set<number>>();
  const destinations = new Map<string, string>();
  for (const c of candidates.clusters) {
    const b = profiles.get(c.id)!;
    const pool: Row[] = [];
    for (const id of c.deckIds) {
      assert(!destinations.has(id), "Duplicate candidate " + id);
      destinations.set(id, c.id);
      const list = observations.get(id);
      if (!list) continue;
      const { sighting, season } = list;
      const day = sighting.eventDate.slice(0, 10);
      const deck = byDeck.get(id)!;
      // Include champions and spirits here. SeasonalList.cards intentionally
      // excludes champions for prevalence, but replay masks specific signatures.
      const eligible = ([i, q]: readonly [number, number]) => q > 0 && day >= (cards[i].release ?? "");
      const main = new Map(deck.main.filter(eligible));
      const present = new Set([...main.keys(), ...deck.material.filter(eligible).map(([i]) => i)]);
      pool.push({ id, day, season, player: sighting.player, event: sighting.eventId, main, present });
    }
    assert.equal(pool.length, b.decks);
    rows.set(c.id, pool);
    const ids = new Set<number>();
    for (const g of cohorts) {
      if (!b.seasons[g.seasonId] || !(g.scope === "overall" ||
        (g.scope === "level" && g.value === String(levels.get(c.id))) ||
        (g.scope === "element" && g.value === b.element))) continue;
      for (const r of g.main) if (r[5] >= criteria.persistentSeasons) ids.add(r[0]);
    }
    broad.set(c.id, ids);
  }
  const result = membership(report, replay(report, rows, cards, broad), rows, cards);
  const outgoing = new Map<string, Set<string>>();
  for (const { deck, from, to } of result.ledger) {
    assert.equal(destinations.get(deck), from);
    destinations.set(deck, to);
    const targets = outgoing.get(from) ?? new Set<string>();
    targets.add(to);
    outgoing.set(from, targets);
  }
  const secondaryPackages: Record<string, string[][]> = {};
  for (const variant of result.variants) for (const { deck, packages } of variant.tags) {
    if (packages.length && variant.family.includes(destinations.get(deck)!)) secondaryPackages[deck] = packages;
  }
  return { destinations, outgoing, secondaryPackages };
}

export function verifyMembership(taxonomy: ArchetypeTaxonomyData, plan: ReturnType<typeof classifyMembership>) {
  const expected = new Map(plan.destinations);
  const standardSuccessors: Record<string, string[]> = {};
  for (const c of taxonomy.clusters) {
    for (const id of c.deckIds) {
      assert.equal(expected.get(id), c.id, "Unexpected assignment " + id);
      expected.delete(id);
    }
    const targets = plan.outgoing.get(c.id);
    if (targets && !targets.has(c.id)) standardSuccessors[c.id] = [...targets];
  }
  assert.equal(expected.size, 0, "Lost deck associations");
  return { ...taxonomy, standardSuccessors, secondaryPackages: plan.secondaryPackages };
}
