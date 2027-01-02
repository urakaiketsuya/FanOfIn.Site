import assert from "node:assert/strict";
import test from "node:test";
import { challengeGoal, challengeHint } from "../src/features/learn-to-play/challenge";
import { suggestedReserves, type CardId } from "../src/features/learn-to-play/practiceTurn";

test("challenge prompts leave the card and Song choices to the player", () => {
  assert.doesNotMatch(challengeGoal("ally", "Play Gusty Fan", 0), /Gusty Fan/);
  assert.doesNotMatch(challengeGoal("songs", "Choose Chromatic", 0), /Chromatic/);
  assert.equal(challengeGoal("boostPay", "Breezy Consonance", 2), "Reserve cards");
  assert.equal(challengeGoal("findLethal", "Find lethal", 0), "Win for the least reserve");
});

test("Casella describes the opponent's turn and adapts to remaining reserve choices", () => {
  const hand: CardId[] = ["openingHarmony", "prelate", "vestal", "discharge"];
  const suggestions = suggestedReserves("allyPay", hand, 2);
  const reply = challengeHint("allyPay", "Casella", "Try the suggested cards", suggestions);
  assert.match(reply, /Breezy Consonance/);
  assert.match(reply, /Tailwind Vestal/);
  assert.doesNotMatch(reply, /Dielectric Prelate/);
  assert.match(challengeHint("entered", "Beatrice", "My turn", []), /DisCorp Retainer/);
});

test("lethal hints follow the winning plan for the actual board", () => {
  const ask = (plan: 3 | 5 | 7 | 12) => challengeHint("findLethal", "Casella", "", [], plan);
  assert.match(ask(3), /Attack now/);
  assert.match(ask(5), /Enjoining Melody/);
  assert.match(ask(7), /Breezy Consonance/);
  assert.match(ask(12), /attack for 5.*attack for 7/);
});
