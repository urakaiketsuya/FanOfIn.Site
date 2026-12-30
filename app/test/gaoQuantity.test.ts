import assert from "node:assert/strict";
import test from "node:test";
import { gaoQuantitySuggestion } from "../src/features/simulator/gaoQuantity";

test("suggestions require a unique usual quantity, supported samples and a legal alternative", () => {
  const entry = { cardId: "sample", matches: 50, wins: 20, draws: 0, quantities: [
    { copies: 2, matches: 30, wins: 3, draws: 0 }, { copies: 3, matches: 20, wins: 17, draws: 0 },
  ] };
  assert.equal(gaoQuantitySuggestion(entry, 4)?.quantity, 3);
  assert.equal(gaoQuantitySuggestion(entry, 2), null);
  entry.quantities[1].matches = 30;
  assert.equal(gaoQuantitySuggestion(entry, 4), null);
  entry.quantities[1] = { copies: 3, matches: 7, wins: 7, draws: 0 };
  assert.equal(gaoQuantitySuggestion(entry, 4), null);
});
