import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import type { SimulatorSummary } from "../../shared/src/simulator-types";
import { analyzeGao } from "../src/gao";
import fixture from "./fixtures/match-submission-v1.json";

const worker = (exports as unknown as { default: Fetcher }).default;
const line = (cardId: string, quantity = 1) => ({ cardId, quantity });
const rai = {
  main: [line("arcane-blast", 3), line("arcane-sight"), line("spellshield-arcane")],
  material: [line("tafqldAGRF"), line("zdIhSL5RhK"), line("rai-mana-weaver")],
  sideboard: [line("lorraine-blademaster")], song: [],
};
const lorraine = { ...rai, main: [line("abiding-figures", 4)], material: [line("TJTeWcZnsQ")] };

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
