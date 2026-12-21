import {
  buildSpiritCanonicalNames, compareDecay, decayDay, decayHistory, decaySections, decayWindow, decodeCardLines, swapGroups, templateKey,
  type ArchetypeCluster, type DeckCardIndexEntry, type DeckSighting, type DecayData, type DecayRow, type DecayScope,
} from "@gatcg/shared";
import type { CardSignature } from "../cards/catalog.js";

export function computeDecayData(
  sightings: DeckSighting[], decks: DeckCardIndexEntry[], names: string[],
  clusters: ArchetypeCluster[], catalog: CardSignature[], generatedAt: string,
): DecayData {
  const eligible = sightings.filter(s => s.format === "standard" && s.wins + s.losses + s.ties > 0
    && Number.isFinite(s.winRate) && Number.isFinite(decayDay(s.eventDate)));
  const end = eligible.reduce((max, s) => Math.max(max, decayDay(s.eventDate)), 0);
  const through = new Date(end * 86400000).toISOString().slice(0, 10);
  const byId = new Map(eligible.filter(s => decayDay(s.eventDate) > end - 180).map(s => [s.deckId, s]));
  const periods = Array.from({length: 6}, () => ({ seasons: new Set<string>(), sets: new Set<string>() }));
  const periodAt = (day: number) => periods[5 - Math.floor((end - day) / 30)];
  for (const s of byId.values()) if (s.seasonName) periodAt(decayDay(s.eventDate))?.seasons.add(s.seasonName);
  const partialHistory = new Set<string>();
  for (const card of catalog) {
    const releases = (card.editions ?? []).filter(e=>e.releaseDate);
    const first = Math.min(...releases.map(e=>decayDay(e.releaseDate.slice(0,10))).filter(Number.isFinite));
    if (Number.isFinite(first) && first > end - 179) partialHistory.add(card.name);
    for (const e of releases) periodAt(decayDay(e.releaseDate.slice(0,10)))?.sets.add(e.setPrefix);
  }
  const byName = new Map(catalog.map(c => [c.name, c]));
  const canonical = buildSpiritCanonicalNames(catalog);
  const slots = new Map(catalog.map(c => [c.name, JSON.stringify([[...c.types].sort(), [...c.elements].sort(), c.cost_memory, c.cost_reserve])]));
  const templates = new Map(catalog.map(c => [c.name, templateKey(c)]));
  const builds = new Map<string, ArchetypeCluster>();
  for (const c of clusters) for (const id of c.deckIds) builds.set(id, c);
  const scopes = new Map<string, DecayScope>();
  for (const section of decaySections) {
    const populations = new Map<string, { title: string; rows: DecayRow[] }>();
    for (const deck of decks) {
      const s = byId.get(deck.deckId);
      if (!s || !deck.main.length) continue;
      const cards = new Map<string, number>();
      for (const { name, quantity } of decodeCardLines(deck[section], names)) {
        const card = byName.get(name);
        if (!card || card.types.includes("CHAMPION") || card.legality?.STANDARD?.limit === 0 || quantity <= 0) continue;
        cards.set(name, (cards.get(name) ?? 0) + quantity);
      }
      const row = { day: decayDay(s.eventDate), winRate: s.winRate, cards };
      function include(key: string, title: string) {
        const group = populations.get(key) ?? { title, rows: [] as DecayRow[] };
        group.rows.push(row);
        populations.set(key, group);
      }
      include("all", "All Champions");
      if (s.championName) {
        include("champion:" + s.championName, s.championName);
        const spirit = decodeCardLines(deck.material, names).find(l => byName.get(l.name)?.subtypes.includes("SPIRIT"));
        if (spirit) {
          const base = canonical.get(spirit.name) ?? spirit.name;
          include("spirit:" + s.championName + ":" + base, s.championName + " · " + base);
        }
      }
      const build = builds.get(deck.deckId);
      if (build) include("build:" + build.id, build.name);
    }
    for (const [key, { title, rows }] of populations) {
      const current = rows.filter(r => r.day > end - 90);
      if (current.length < 30 || rows.length - current.length < 30) continue;
      const scope: DecayScope = scopes.get(key) ?? { key, title, prior: rows.length - current.length, recent: current.length, entries: [] };
      const before = decayWindow(rows.filter(r => r.day <= end - 90));
      const after = decayWindow(current);
      const months = Array.from({length: 6}, (_, i) => decayWindow(rows.filter(r => Math.floor((end - r.day) / 30) === 5 - i)));
      const rising = new Map<string, {name: string; rise: number}>();
      for (const [name, sample] of after.cards) {
        const template = templates.get(name);
        const rise = sample.n / scope.recent - (before.cards.get(name)?.n ?? 0) / scope.prior;
        for (const key of [template, slots.get(name)]) {
          if (key && sample.n >= 10 && rise >= .05 && rise > (rising.get(key)?.rise ?? 0)) rising.set(key, {name, rise});
        }
      }
      for (const name of before.cards.keys()) {
        if (partialHistory.has(name)) continue;
        const result = compareDecay(before, after, name);
        if (!result) continue;
        const sibling = rising.get(templates.get(name) ?? "");
        const candidate = result.decay >= .1 && (sibling ?? rising.get(slots.get(name) ?? ""));
        const replacement = candidate ? { ...candidate, similarEffect: !!sibling, groups: swapGroups(current, name, candidate.name) } : undefined;
        scope.entries.push({ ...result, section, history: decayHistory(months, name), replacement });
      }
      scopes.set(key, scope);
    }
  }
  return { generatedAt, through, periods: periods.map(p => ({seasons:[...p.seasons].sort(), sets:[...p.sets].sort()})), scopes: [...scopes.values()].filter(s => s.entries.length) };
}
