import assert from "node:assert/strict";
import test from "node:test";
import { assertSummary } from "./export.js";

function validSummary() {
  return {
    schemaVersion: 1,
    source: "GrandArchiveSim",
    generatedAt: new Date().toISOString(),
    games: 5,
    firstPlayer: { games: 5, wins: 2, winRate: 0.4 },
    avgTurns: 6.2 as number | null,
    champions: [{ championId: "a", championName: "Champion A" as string | null, element: "FIRE", games: 5, wins: 2, winRate: 0.4 }],
    matchups: [{ champion1: "a", champion1Name: "Champion A" as string | null, champion2: "b", champion2Name: "Champion B" as string | null, games: 5, champion1Wins: 2, champion2Wins: 3 }],
    cardStats: [
      {
        cardId: "card-one",
        games: 5,
        avgDrawn: 2.4,
        avgDrawnToMemory: 0.2,
        avgMaterialized: 1.8,
        avgReserved: 0,
        avgDiscarded: 0.6,
        avgActivated: 1.2,
        winRate: 0.6 as number | null,
        attackEvents: 12,
        avgDamageDealt: 3.5,
        lethalHits: 2,
      },
    ],
    weapons: [{ weaponCardId: "weapon-one", games: 5, attackEvents: 8, cleaveRate: 0.25 }],
    turnStats: [
      {
        turn: 3,
        games: 5,
        avgCardsPlayed: 1.8,
        avgMemorySpent: 2.2,
        avgReserveSpent: 0.4,
        avgDamageDealt: 2.6,
        avgDamageTaken: 1.1,
        avgHealed: 0,
        avgLevel: 2.4,
        avgHp: 11.2,
      },
    ],
  };
}

test("accepts a well-formed summary, including below-threshold-gated cardStats/turnStats/weapons being empty arrays", () => {
  assert.doesNotThrow(() => assertSummary(validSummary()));
  const belowThreshold = { ...validSummary(), cardStats: [], weapons: [], turnStats: [] };
  assert.doesNotThrow(() => assertSummary(belowThreshold));
});

test("accepts a null avgTurns (zero games)", () => {
  const summary = validSummary();
  summary.avgTurns = null;
  assert.doesNotThrow(() => assertSummary(summary));
});

test("accepts null champion names for telemetry from an older Clarent deployment", () => {
  const summary = validSummary();
  summary.champions[0].championName = null;
  summary.matchups[0].champion1Name = null;
  summary.matchups[0].champion2Name = null;
  assert.doesNotThrow(() => assertSummary(summary));
});

test("rejects a negative avgTurns", () => {
  const summary = validSummary();
  summary.avgTurns = -1;
  assert.throws(() => assertSummary(summary), /invalid avgTurns/);
});

test("rejects a weapons entry with an out-of-range cleaveRate", () => {
  const summary = validSummary();
  summary.weapons[0].cleaveRate = 1.5;
  assert.throws(() => assertSummary(summary), /invalid weapon aggregates/);
});

test("rejects a weapons entry with a negative attackEvents", () => {
  const summary = validSummary();
  summary.weapons[0].attackEvents = -1;
  assert.throws(() => assertSummary(summary), /invalid weapon aggregates/);
});

test("rejects a cardStats entry with a negative lethalHits", () => {
  const summary = validSummary();
  summary.cardStats[0].lethalHits = -1;
  assert.throws(() => assertSummary(summary), /invalid card aggregates/);
});

test("accepts a card/turn entry with a null winRate/no appearances distinction", () => {
  const summary = validSummary();
  summary.cardStats[0].winRate = null;
  assert.doesNotThrow(() => assertSummary(summary));
});

test("rejects a cardStats entry with an out-of-range winRate", () => {
  const summary = validSummary();
  summary.cardStats[0].winRate = 1.5;
  assert.throws(() => assertSummary(summary), /invalid card aggregates/);
});

test("rejects a cardStats entry with a negative average", () => {
  const summary = validSummary();
  summary.cardStats[0].avgDrawn = -1;
  assert.throws(() => assertSummary(summary), /invalid card aggregates/);
});

test("rejects a cardStats entry missing a required field", () => {
  const summary = validSummary() as { cardStats: Partial<ReturnType<typeof validSummary>["cardStats"][number]>[] };
  delete summary.cardStats[0].avgActivated;
  assert.throws(() => assertSummary(summary), /invalid card aggregates/);
});

test("rejects a turnStats entry with a negative turn number", () => {
  const summary = validSummary();
  summary.turnStats[0].turn = -1;
  assert.throws(() => assertSummary(summary), /invalid turn aggregates/);
});

test("rejects a turnStats entry with a non-finite average", () => {
  const summary = validSummary();
  summary.turnStats[0].avgHp = Number.POSITIVE_INFINITY;
  assert.throws(() => assertSummary(summary), /invalid turn aggregates/);
});

test("rejects a summary missing the cardStats/weapons/turnStats arrays entirely (pre-normalization API shape)", () => {
  const summary = validSummary() as Partial<ReturnType<typeof validSummary>>;
  delete summary.cardStats;
  delete summary.weapons;
  delete summary.turnStats;
  assert.throws(() => assertSummary(summary), /missing aggregate arrays/);
});


test("catalog enrichment resolves both matchup seats and preserves unknown identities and aggregates", async () => {
  const { enrichSimulatorNames } = await import("@gatcg/shared");
  const summary = validSummary();
  summary.champions[0].championName = null;
  summary.matchups[0].champion1Name = null;
  assertSummary(summary);
  const enriched = enrichSimulatorNames(summary, [{ uuid: "a", name: "Canonical A" }]);
  assert.equal(enriched.champions[0].championName, "Canonical A");
  assert.equal(enriched.matchups[0].champion1Name, "Canonical A");
  assert.equal(enriched.matchups[0].champion2Name, "Champion B");
  assert.equal(enriched.games, summary.games);
  assert.equal(enriched.champions[0].games, summary.champions[0].games);
  assert.equal(summary.champions[0].championName, null);
});

test("validates source aggregates while accepting older snapshots", () => {
  const row = { sourceId: "gao", matches: 0, draws: 0, decks: 0, games: 0, gamesWithTurns: 0, avgTurns: null, firstPlayer: { games: 0, wins: 0, winRate: null } };
  const summary = { ...validSummary(), matchSources: [row, { ...row, sourceId: "clarent" }] };
  const card = { cardId: "sample", matches: 5, decks: 8, wins: 4 };
  const withCard = (entry: typeof card) => ({ ...summary, matchSources: [{ ...row, matches: 5, decks: 10, deckCards: [entry] }, summary.matchSources[1]] });
  assert.doesNotThrow(() => assertSummary(withCard(card)));
  assert.throws(() => assertSummary(withCard({ ...card, matches: 4 })), /source aggregates/);
  assert.throws(() => assertSummary(withCard({ ...card, wins: 6 })), /source aggregates/);
  assert.doesNotThrow(() => assertSummary(summary));
  assert.throws(() => assertSummary({ ...summary, matchSources: [row, row] }), /source aggregates/);
  assert.throws(() => assertSummary({ ...summary, matchSources: [{ ...row, gamesWithTurns: 1 }, summary.matchSources[1]] }), /source aggregates/);
});

test("champion breakdowns reconcile to either source and enforce five-match samples", () => {
  const zero = { games: 0, wins: 0, draws: 0 };
  const record = { matches: 5, wins: 2, draws: 1 };
  const champion = { ...record, name: "Rai", decks: 5, mirrors: 0, first: zero, second: zero,
    turns: 0, gamesWithTurns: 0, opponents: [{ ...record, name: "Lorraine" }], cores: [], elements: [],
    cards: [{ ...record, cardId: "id", quantities: [{ ...record, copies: 2 }] }] };
  const analysis = { classified: 10, multiple: 0, unresolved: 0, champions: [champion] };
  const source = { sourceId: "gao", matches: 5, decks: 10, draws: 1, games: 5, gamesWithTurns: 0,
    avgTurns: null, firstPlayer: { games: 0, wins: 0, winRate: null } };
  const check = (data: typeof analysis, reverse = false) => assertSummary({ ...validSummary(), matchSources: [
    { ...source, sourceId: reverse ? "clarent" : "gao", championAnalysis: data },
    { ...source, sourceId: reverse ? "gao" : "clarent" },
  ] });
  check(analysis);
  check(analysis, true);
  assert.throws(() => check({ ...analysis, multiple: 1 }), /source aggregates/);
  champion.cards[0].quantities[0].matches = 4;
  assert.throws(() => check(analysis), /source aggregates/);
});

test("Standard Spirit card outcomes must fit the cohort and leave five comparisons", async () => {
  const { validChampionAnalysis } = await import("./gao");
  const zero = { games: 0, wins: 0, draws: 0 };
  const results = { matches: 10, wins: 4, draws: 1 };
  const card = { cardId: "id", matches: 5, wins: 4, draws: 0 };
  const champion = { ...results, name: "Rai", decks: 10, mirrors: 0, first: zero, second: zero,
    turns: 0, gamesWithTurns: 0, opponents: [], cores: [], elements: [], cards: [],
    standardBySpirit: [{ ...results, spirit: "Water", cards: [card] }] };
  const check = () => validChampionAnalysis({ sourceId: "gao", matches: 10, decks: 20, draws: 1,
    games: 10, gamesWithTurns: 0, avgTurns: null, firstPlayer: { games: 0, wins: 0, winRate: null },
    championAnalysis: { classified: 10, multiple: 0, unresolved: 10, champions: [champion] } });
  assert.ok(check());
  card.matches = 6;
  assert.ok(!check());
  card.matches = 5;
  card.wins = 5;
  assert.ok(!check());
});

test("Standard card matches reconcile wins, draws and shared-card counts", () => {
  const record = { matches: 5, wins: 3, draws: 1, mirrors: 1 };
  const source = { matches: 5, decks: 10, draws: 1, games: 5, gamesWithTurns: 0,
    avgTurns: null, firstPlayer: { games: 0, wins: 0, winRate: null }, standardCards: { id: record } };
  const check = () => assertSummary({ ...validSummary(), matchSources: [
    { ...source, sourceId: "gao" }, { ...source, sourceId: "clarent" },
  ] });
  check();
  record.mirrors++;
  assert.throws(check, /source aggregates/);
});
