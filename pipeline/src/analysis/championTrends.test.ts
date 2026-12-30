import assert from "node:assert/strict";
import { test } from "node:test";
import type { DeckSighting } from "@gatcg/shared";
import { computeChampionTrends } from "./championTrends.js";

test("additional champion cohorts share the registered population denominator", () => {
  const sightings = [
    { deckId: "1:1", championName: "Diao Chan", weightedScore: 3 },
    { deckId: "1:2", championName: "Tristan", weightedScore: 9 },
  ].map(row => ({
    ...row, seasonId: 1, seasonName: "Test", eventId: 1, eventDate: "2026-12-01",
    winner: false, topCut: false, winRate: 0.5,
  })) as DeckSighting[];
  const regular = computeChampionTrends(sightings);
  const expanded = computeChampionTrends(sightings, new Map([["1:1", "Lu Bu"]]));
  assert.deepEqual(expanded.champions.filter(row => row.championName !== "Lu Bu"), regular.champions);
  const luBu = expanded.champions.find(row => row.championName === "Lu Bu")!.seasons[0];
  assert.equal(luBu.deckCount, 1);
  assert.equal(luBu.shareOfSeason, 0.25);
  assert.equal(sightings[0].championName, "Diao Chan");
});
