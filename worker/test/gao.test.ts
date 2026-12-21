import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import type { SimulatorSummary } from "../../shared/src/simulator-types";
import { analyzeGao, gaoDeckCards, standardCards } from "../src/gao";
import fixture from "./fixtures/match-submission-v1.json";

const worker = (exports as unknown as { default: Fetcher }).default;
const line = (cardId: string, quantity = 1) => ({ cardId, quantity });
const rai = {
  main: [line("pn9gQjV3Rb", 3), line("XLrHaYV9VB"), line("RUqtU0Lczf")],
  material: [line("tafqldAGRF"), line("zdIhSL5RhK"), line("6ILtLfjQEe")],
  sideboard: [line("lorraine-blademaster")], song: [],
};
const lorraine = { ...rai, main: [line("XigkNI4cqd", 4)], material: [line("TJTeWcZnsQ")] };

it("publishes anonymous GAO champion results with match and game denominators", async () => {
  for (let i = 0; i < 6; i++) {
    const id = "gao-champions-" + i;
    const players = (i % 2 ? [lorraine, rai] : [rai, lorraine]).map((sections, index) =>
      ({ seat: index + 1, participantType: "human", deck: { sections } }));
    const games = [1, 2, i === 5 ? null : 1].map((winnerSeat, index) => ({
      gameNumber: index + 1, winnerSeat, outcome: winnerSeat ? "win" : "draw", endReason: "normal",
      firstPlayerSeat: index === 2 ? undefined : index + 1, turns: index === 2 ? undefined : 8 + index,
    }));
    const body = { ...fixture, submissionId: id, source: { matchId: id }, bestOf: 3, players, games,
      result: { winnerSeat: i === 5 ? null : 1, outcome: i === 5 ? "draw" : "win", wins: { 1: i === 5 ? 1 : 2, 2: 1 } } };
    const response = await worker.fetch("https://worker.test/v1/grand-archive/matches", {
      method: "POST", headers: { Authorization: "Bearer " + "a".repeat(32), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(201);
  }
  const summary = await (await worker.fetch("https://worker.test/v1/grand-archive/analytics/summary")).json<SimulatorSummary>();
  const analysis = summary.matchSources?.find(s => s.sourceId === "gao")?.championAnalysis;
  expect(analysis).toMatchObject({ classified: 12, multiple: 0, unresolved: 0 });
  const result = analysis?.champions.find(c => c.name === "Rai");
  expect(result).toMatchObject({ matches: 6, wins: 3, draws: 1, mirrors: 0, decks: 6,
    first: { games: 6, wins: 6 }, second: { games: 6, wins: 0 }, gamesWithTurns: 12, turns: 102,
    opponents: [{ name: "Lorraine", matches: 6, wins: 3, draws: 1 }],
    elements: [{ name: "ARCANE + WATER", matches: 6 }], cores: [{ name: "Arcane Rai — Arcane Blast", matches: 6 }],
  });
  expect(result?.cards.find(c => c.cardId === "pn9gQjV3Rb")?.quantities).toEqual([{ copies: 3, matches: 6, wins: 3, draws: 1 }]);
  expect(JSON.stringify(analysis)).not.toMatch(/gao-champions-|lorraine-blademaster|sections|seat|submissionId/);
  expect(summary.matchSources?.find(s => s.sourceId === "clarent")?.championAnalysis).toBeUndefined();
  expect(summary.games).toBe(0);
});

it("separates mirrors, ambiguous lines and unknown IDs, suppressing small samples", () => {
  const row = { leftDeck: JSON.stringify(rai), rightDeck: JSON.stringify(lorraine), games: "[]", winner: 1 };
  const other = (material: typeof rai.material) => ({ ...row, rightDeck: JSON.stringify({ ...rai, material }) });
  const rows = [other(rai.material), other([...rai.material, ...lorraine.material]), other([line("unknown")]),
    other([line("tafqldAGRF")]), row, row, row, row];
  const result = analyzeGao(rows, 5);
  expect(result).toMatchObject({ classified: 13, multiple: 1, unresolved: 2,
    champions: [{ name: "Rai", decks: 9, matches: 7, mirrors: 1, opponents: [], gamesWithTurns: 0 }] });
});

it("requires both sides of Standard Spirit comparisons and counts copies once", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    format: "standard", winner: i < 5 ? 1 : 2, games: "[]",
    leftDeck: JSON.stringify(i < 5 ? rai : { ...rai, main: rai.main.slice(1) }),
    rightDeck: JSON.stringify(lorraine),
  }));
  const cohorts = (sample: typeof rows) => analyzeGao(sample, 5).champions.find(c => c.name === "Rai")?.standardBySpirit;
  expect(cohorts(rows.slice(1))).toEqual([]);
  expect(cohorts([...rows, { ...rows[0], format: "pantheon" }, { ...rows[0], rightDeck: rows[0].leftDeck }]))
    .toEqual([{ spirit: "Spirit of Water", matches: 10, wins: 5, draws: 0,
      cards: [{ cardId: expect.any(String), matches: 5, wins: 5, draws: 0 }] }]);
});

it("recovers champion results from Main and Material collisions without adding deck evidence", () => {
  const matches = [
    { ...rai, main: [...rai.main, line("1k2jb8mau1")] }, // Baihua printing / Shimmering Refraction card
    { ...rai, material: [...rai.material, line("sphwpjsznn")] }, // Fragmented Spirit of Fire printing / Stonescale Band card
  ].map(deck => ({
    format: "standard", winner: 1, games: JSON.stringify([{ first: 1, winner: 1, turns: 8 }]),
    leftDeck: JSON.stringify(deck), rightDeck: JSON.stringify(lorraine),
  }));
  expect(analyzeGao(matches, 1)).toMatchObject({ classified: 2, unresolved: 2 });
  expect(analyzeGao(matches, 1, { recoverChampionCollisions: true })).toMatchObject({
    classified: 4, multiple: 0, unresolved: 0,
    champions: [{
      name: "Lorraine", opponents: [{ name: "Rai", matches: 2 }],
    }, {
      name: "Rai", decks: 2, matches: 2, wins: 2, gamesWithTurns: 2, turns: 16,
      first: { games: 2, wins: 2 }, opponents: [{ name: "Lorraine", matches: 2 }],
      elements: [], cores: [], cards: [], standardBySpirit: [],
    }],
  });
});

it("requires a certain Material champion and rejects a collision that could introduce another line", () => {
  const row = { winner: 1, games: "[]", rightDeck: JSON.stringify(lorraine) };
  const ambiguousChampion = line("7ozuj68m69"); // Diana, Deadly Duelist printing / Erupting Rhapsody card
  const matches = [
    [...rai.material, ambiguousChampion],
    [ambiguousChampion],
    [...rai.material, line("unknown-material-id")],
  ].map(material => ({ ...row, leftDeck: JSON.stringify({ ...rai, material }) }));
  expect(analyzeGao(matches, 1, { recoverChampionCollisions: true })).toMatchObject({
    classified: 3, multiple: 0, unresolved: 3,
    champions: [{ name: "Lorraine", opponents: [] }],
  });
});

it("excludes recovered champion mirrors from both players' results", () => {
  const mirror = { ...rai, main: [...rai.main, line("1k2jb8mau1")] };
  const conditions = { recoverChampionCollisions: true };
  const row = { winner: 1, games: "[]", leftDeck: JSON.stringify(mirror), rightDeck: JSON.stringify(rai) };
  const other = { ...row, leftDeck: JSON.stringify(rai), rightDeck: JSON.stringify(lorraine) };
  expect(analyzeGao([row, other], 1, conditions).champions.find(champion => champion.name === "Rai"))
    .toMatchObject({ decks: 3, matches: 1, mirrors: 1, opponents: [{ name: "Lorraine", matches: 1 }] });
});

it("uses the declared card UUID namespace and never falls back to a printing alias", () => {
  const collision = { ...rai, main: [line("1k2jb8mau1"), line("dPtl3qCIug")] };
  const leftDeck = JSON.stringify(collision);
  const rightDeck = JSON.stringify(lorraine);
  const historical = { winner: 1, format: "standard", games: "[]", leftDeck, rightDeck };
  const typed = { ...historical, cardIdNamespace: "card-uuid" as const };
  expect(gaoDeckCards([historical, typed], 1)).toContainEqual({ cardId: "1k2jb8mau1", decks: 1, matches: 1, wins: 1 });
  const cards = standardCards([historical, typed], 1);
  expect(cards["1k2jb8mau1"]).toEqual({ matches: 1, wins: 1, draws: 0, mirrors: 0 });
  expect(cards.i59eamoov0).toBeUndefined();
  expect(standardCards([typed], 1)).not.toHaveProperty("DpHDGaX2Pn");

  // A known Baihua on one side cannot be treated as a definite non-mirror
  // when the other side's untyped ID might also be Baihua.
  const opposite = { ...historical, rightDeck: JSON.stringify({ ...lorraine, main: [line("i59eamoov0")] }) };
  expect(standardCards([opposite], 1, { excludeUncertainOpponents: true }).i59eamoov0).toBeUndefined();
});
