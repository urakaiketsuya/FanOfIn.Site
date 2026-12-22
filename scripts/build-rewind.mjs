import { buildPortraits } from "./rewind-art.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { competitionMatches } from "@gatcg/shared";
import { metadataChampion } from "../pipeline/src/omnidex/decklistMetadata.ts";

const read = (name) =>
  JSON.parse(
    readFileSync(new URL("../data/" + name + ".json", import.meta.url), "utf8"),
  );
const output = new URL("../app/public/rewind-data/", import.meta.url);
mkdirSync(output, { recursive: true });
const write = (name, data) =>
  writeFileSync(new URL(name + ".json", output), JSON.stringify(data));
const { events, generatedAt } = read("omnidex/index");
const names = Object.fromEntries(
  read("omnidex/players")
    .players.filter((p) => p.id > 0)
    .map((p) => [p.id, p.username]),
);
const champions = new Map(
  read("analysis/deck-popularity-index").entries.map((d) => [
    d.deckId,
    d.championName,
  ]),
);
const { cards: catalog } = read("card-catalog");
// Ship small image references with the directory so artwork doesn't wait for IndexedDB.
const artwork = Object.create(null);
for (const card of catalog) {
  if (!card.types.includes("CHAMPION") || !card.level) continue;
  const banner = card.editions.find((e) => e.graphics?.banner?.length)?.graphics
    .banner;
  const tall = banner?.find((b) => b.name === "tall")?.image;
  const wide = banner?.find((b) => b.name === "wide")?.image;
  if (tall || wide)
    (artwork[card.name.split(",")[0].trim()] ??= []).push({ tall, wide });
}
const spirits = new Map(
  catalog
    .filter((c) => c.level === 0 && c.types.includes("CHAMPION"))
    .map((c) => [c.name, c.element]),
);
const years = {};
const judgeYears = {};
const judges = read("omnidex/judges").judges;
const veterans = new Set();
const history = new Map();
const bump = (map, key) => {
  if (key) map.set(key, (map.get(key) || 0) + 1);
};
const top = (map) =>
  [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];

for (const year of new Set(events.map((e) => e.date.slice(0, 4)).sort())) {
  const players = new Map();
  const field = new Map();
  const usage = new Map();
  function cohort(key) {
    if (!usage.has(key)) usage.set(key, { lists: 0, cards: new Map() });
    return usage.get(key);
  }
  const overall = cohort(null);
  function staple(group, name, threshold) {
    return (group.cards.get(name) ?? 0) >= group.lists * threshold;
  }
  const schedule = events
    .filter(
      (e) =>
        e.date.startsWith(year) &&
        e.status === "complete" &&
        e.date <= generatedAt &&
        !/team/i.test(e.format),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  for (const e of schedule) {
    const b = read("omnidex/events/" + e.id);
    if (b.teams?.length || b.event.status !== "complete") continue;
    const meta = new Map(
      Array.isArray(b.decklistMetadata)
        ? b.decklistMetadata.map((d) => [d.player, d])
        : [],
    );
    const lists = new Map(
      Array.isArray(b.decklists)
        ? b.decklists
            .filter((d) => d.visible !== false && d.decklist?.main?.length)
            .map((d) => [d.player, d.decklist])
        : [],
    );
    const picks = new Map();
    const roster = new Map(b.players.map((p) => [p.id, p]));
    for (const [id, p] of roster) {
      if (!names[id]) continue;
      if (!players.has(id))
        players.set(id, {
          events: 0,
          w: 0,
          l: 0,
          d: 0,
          run: 0,
          streak: 0,
          lists: 0,
          champs: new Map(),
          results: [],
          byChampion: new Map(),
          faced: new Map(),
          elements: new Map(),
          cards: new Map(),
          opponents: new Map(),
          countries: new Set(),
        });
      const r = players.get(id);
      r.events++;
      if (e.hostCountry && e.hostCountry !== "??")
        r.countries.add(e.hostCountry);
      const place = p.finalPlacement;
      if (
        place > 0 &&
        place <= roster.size &&
        (!r.best ||
          place < r.best.place ||
          (place === r.best.place && roster.size > r.best.size))
      )
        r.best = { place, size: roster.size, name: e.name };
      const m = meta.get(id);
      const pick = champions.get(e.id + ":" + id) || metadataChampion(m);
      picks.set(id, pick);
      bump(r.champs, pick);
      bump(field, pick);

      const list = lists.get(id);
      const elements = m?.elements?.length
        ? m.elements.map((x) => x.name)
        : list?.material?.map((c) => spirits.get(c.card));
      for (const element of new Set(elements)) bump(r.elements, element);
      if (list) {
        r.lists++;
        const groups = pick ? [overall, cohort(pick)] : [overall];
        for (const group of groups) group.lists++;
        for (const name of new Set(list.main.map((c) => c.card))) {
          bump(r.cards, name);
          for (const group of groups) bump(group.cards, name);
        }
      }
    }
    for (const { a, b: other, winner } of competitionMatches(
      b.pairingsByRound,
    )) {
      for (const [id, opp] of [
        [a, other],
        [other, a],
      ]) {
        if (!roster.has(id) || !players.has(id)) continue;
        const r = players.get(id);
        const result = winner === null ? "d" : winner === id ? "w" : "l";
        r[result]++;
        r.results.push(Number(result === "w"));
        const opponentPick = picks.get(opp);
        if (opponentPick) {
          const score = r.faced.get(opponentPick) ?? { wins: 0, total: 0, draws: 0 };
          score.draws += Number(result === "d");
          score.total++;
          score.wins += Number(result === "w");
          r.faced.set(opponentPick, score);
        }
        const pick = picks.get(id);
        if (pick) {
          const score = r.byChampion.get(pick) ?? { wins: 0, total: 0 };
          score.total++;
          score.wins += Number(result === "w");
          r.byChampion.set(pick, score);
        }
        r.run = result === "w" ? r.run + 1 : 0;
        r.streak = Math.max(r.streak, r.run);
        if (!names[opp]) continue;
        const rival = r.opponents.get(opp) ?? {
          name: names[opp],
          w: 0,
          l: 0,
          d: 0,
          n: 0,
        };
        rival[result]++;
        rival.n++;
        r.opponents.set(opp, rival);
      }
    }
  }
  // Judge assignments include team events. Keep them out of competitor
  // rankings, matchup samples, year comparisons and twin matching.
  const completed = new Map(events.filter(e => e.date.startsWith(year) &&
    e.date <= generatedAt && e.status === "complete").map(e => [e.id, e]));
  if (!completed.size) continue;
  const shards = {};
  const peers = new Map();
  const known = [...field.values()].reduce((a, b) => a + b, 0);
  const share = (pick) => field.get(pick) / known;
  const counts = [...players.values()]
    .map((p) => p.events)
    .sort((a, b) => b - a);
  const ranks = new Map(
    counts.map((n, i) => [n, Math.ceil((100 * (i + 1)) / counts.length)]),
  );
  for (const [id, p] of players) {
    const {
      champs,
      elements,
      cards,
      opponents,
      countries,
      run,
      results,
      byChampion,
      faced,
      ...stats
    } = p;
    const rival = [...opponents.values()].sort((a, b) => b.n - a.n)[0];
    const champion = top(champs);
    const roster = [...champs.keys()].sort((a, b) =>
      champs.get(b) - champs.get(a) || a.localeCompare(b));
    const common = roster.map(cohort).filter((group) => group.lists >= 5);
    for (const name of cards.keys()) {
      if (staple(overall, name, 0.1) || common.some((g) => staple(g, name, 0.25)))
        cards.delete(name);
    }
    const distinct = [...cards].map(([name, count]) => ({
      name, count, decks: overall.cards.get(name), lists: overall.lists,
    })).sort((a, b) => a.decks - b.decks || b.count - a.count || a.name.localeCompare(b.name));
    const matchups = [...faced].filter(([, s]) => s.total >= 3)
      .map(([name, s]) => ({ name, w: s.wins, d: s.draws, l: s.total - s.wins - s.draws,
        total: s.total, rate: s.wins / s.total }));
    const strongest = matchups.toSorted((a,b) => b.rate-a.rate || b.total-a.total)[0];
    const toughest = matchups.toSorted((a,b) => a.rate-b.rate || b.total-a.total)[0];
    const previous = history.get(id);
    history.set(id, { year, events: p.events, w: p.w, l: p.l, d: p.d });
    const half = Math.floor(results.length / 2);
    const wins = (values) => values.reduce((sum, n) => sum + n, 0);
    const improved =
      half >= 10 &&
      wins(results.slice(-half)) - wins(results.slice(0, half)) >= 0.2 * half;
    const specialist = [...byChampion.values()].some(
      (s) => s.total >= 15 && s.wins / s.total >= 0.7,
    );
    let popularGames = 0,
      popularWins = 0,
      rare = 0;
    for (const [pick, score] of faced)
      if (share(pick) >= 0.05) {
        popularGames += score.total;
        popularWins += score.wins;
      }
    for (const [pick, n] of champs) if (share(pick) < 0.01) rare += n;
    const badges = [
      p.best?.place === 1 && "Champion",
      improved && "Rising Star",
      rare >= 3 && rare >= p.events / 2 && "Off-Meta Menace",
      popularGames >= 10 && popularWins / popularGames >= 0.65 && "Gatekeeper",
      specialist && "Specialist",
      p.streak >= 5 && "Hot Hand",
      countries.size >= 3 && "Traveler",
      champion?.[1] >= 3 && champion[1] / p.events >= 0.8 && "Loyalist",
      champs.size >= 5 && "Brewer",
      p.events >= 10 && ranks.get(p.events) <= 10 && "Grinder",
    ].filter(Boolean);
    (shards[id % 64] ??= {})[id] = {
      ...stats,
      champion,
      roster,
      element: top(elements),
      signature: top(cards),
      rare: distinct[0],
      unusual: distinct.slice(1)
        .filter(c => c.decks === distinct[0].decks || c.decks / c.lists < 0.01)
        .map(c => c.name),
      previous: Number(previous?.year) === Number(year) - 1 ? previous : undefined,
      matchups: strongest?.rate > toughest?.rate ? [strongest, toughest] : undefined,
      rival: rival?.n >= 2 ? rival : undefined,
      rank: ranks.get(p.events),
      badges: badges.length
        ? badges.slice(0, 4)
        : [!veterans.has(id) ? "Rookie" : "Contender"],
    };
    if (champion) {
      if (!peers.has(champion[0])) peers.set(champion[0], []);
      peers.get(champion[0]).push(id);
    }
    veterans.add(id);
  }
  const recap = (id) => shards[id % 64][id];
  for (const ids of peers.values()) {
    for (const id of ids) {
      const a = recap(id);
      const picks = new Set(a.roster);
      let best = -1;
      for (const other of ids) {
        if (other === id) continue;
        const b = recap(other);
        const shared = b.roster.filter((pick) => picks.has(pick)).length;
        const overlap = shared / (picks.size + b.roster.length - shared);
        const activity = Math.min(a.events, b.events) / Math.max(a.events, b.events);
        const element = a.element && a.element[0] === b.element?.[0];
        const ma = a.w + a.l + a.d;
        const mb = b.w + b.l + b.d;
        const record = ma && mb ? 1 - Math.abs(a.w / ma - b.w / mb) : 0;
        const score = 4 * overlap + 3 * activity + (element ? 2 : 0) + record;
        if (score > best || (score === best && other < a.twin.id)) {
          best = score;
          a.twin = { id: other, name: names[other], events: b.events, shared };
        }
      }
      if (a.twin) {
        const b = recap(a.twin.id);
        const opponent = players.get(id).opponents.get(a.twin.id);
        const cards = players.get(id).cards;
        const otherCards = players.get(a.twin.id).cards;
        Object.assign(a.twin, {
          similarity: Math.round(best * 10),
          w: b.w, l: b.l, d: b.d,
          champions: a.roster.filter(c => b.roster.includes(c)).slice(0, 3),
          signature: [a.signature?.[0], b.signature?.[0]].find(c => c && cards.has(c) && otherCards.has(c)),
          meetings: opponent,
        });
      }
    }
  }
  const ids = new Set(players.keys());
  judgeYears[year] = [];
  for (const judge of judges) {
    if (judge.id <= 0 || !judge.username) continue;
    const assignments = [...new Set(judge.eventIds)].map(id => completed.get(id))
      .filter(Boolean).sort((a,b) => b.playerCount - a.playerCount || a.id - b.id);
    if (!assignments.length) continue;
    const largest = assignments[0];
    const hosts = new Map();
    for (const e of assignments) bump(hosts, e.hostName);
    const id = judge.id;
    ids.add(id);
    judgeYears[year].push(id);
    names[id] ??= judge.username;
    const season = (shards[id % 64] ??= {})[id] ??= {
      events: 0, w: 0, l: 0, d: 0, lists: 0, streak: 0, badges: ["Judge"],
    };
    season.judging = {
      events: assignments.length,
      entries: assignments.reduce((n,e) => n + e.playerCount, 0),
      days: new Set(assignments.map(e => e.date.slice(0,10))).size,
      largest: { name: largest.name, size: largest.playerCount },
      host: top(hosts),
    };
  }
  for (const [key, data] of Object.entries(shards))
    write(year + "-" + key, data);
  years[year] = [...ids];
}
const portraits = await buildPortraits(catalog, output);
write("index", { names, years, judgeYears, generatedAt, artwork, portraits });
console.log("Rewind seasons:", Object.values(years).flat().length);
