import assert from "node:assert/strict";
import test from "node:test";
import type { OmnidexEventBundle } from "../omnidex/cache.js";
import type { CardSignature } from "../cards/catalog.js";
import { standardMatches } from "./standardMatches.js";

test("actual pairings count each card once, skip byes and deduplicate rounds, players and events", () => {
  const index = new Map(["A", "B", "Rai", "Lorraine"].map(name => [name, {
    name, types: name.length > 1 ? ["CHAMPION"] : [], subtypes: [],
  } as unknown as CardSignature]));
  const line = (card: string) => ({ card, quantity: 3 });
  const pairing = (id: number, ...statuses: string[]) => ({ id, status: "complete",
    pairing: statuses.map((status, i) => ({ id: i + 1, status })) });
  const round = { round: 1, pairings: [pairing(1, "winner", "loser"), pairing(2, "winner"), pairing(3, "winner", "winner")] };
  const event = { id: 1, event: { format: "standard", status: "complete" }, teams: [], standings: { error: "missing" },
    decklists: ["Rai", "Lorraine"].map((name, i) => ({ player: i + 1, decklist: {
      main: i ? [line("B")] : [line("A"), line("A"), line("B")],
      material: [line(name)], sideboard: [line("A")],
    } })),
    pairingsByRound: [round, round, { round: 2, pairings: [pairing(1, "tied", "tied")] }],
  } as unknown as OmnidexEventBundle;
  const data = standardMatches([event, event, { ...event, id: 2, event: { ...event.event, format: "pantheon" } }], index);
  assert.deepEqual(data.cards.A, { matches: 2, wins: 1, draws: 1, mirrors: 0 });
  assert.deepEqual(data.cards.B, { matches: 2, wins: 0, draws: 0, mirrors: 2 });
  assert.deepEqual(data.decks, { "1:1": [2, 1, 1], "1:2": [2, 0, 1] });
  if (Array.isArray(event.decklists)) event.decklists[1].decklist.material = [line("Rai")];
  assert.deepEqual(standardMatches([event], index).decks, {});
});
