import assert from "node:assert/strict";
import test from "node:test";
import { binomialCoefficient } from "@gatcg/shared";
import { glimpseAdjustedOdds } from "../src/features/deckbuilder/glimpseOdds";
import { probabilityAtLeast } from "../src/features/deckbuilder/synergyReadiness";

test("draw counts agree with exact Pascal rows including impossible draws", () => {
  let row = [1n];
  for (let n = 0; n <= 120; n++) {
    for (const order of ["symmetric", "descending", "full"] as const) {
      assert.equal(binomialCoefficient(n, -1, order), 0);
      assert.equal(binomialCoefficient(n, n + 1, order), 0);
      row.forEach((exact, k) => {
        const expected = Number(exact);
        const actual = binomialCoefficient(n, k, order);
        if (n <= 40) assert.equal(actual, expected);
        else assert.ok(Math.abs(actual - expected) <= expected * 1e-14, `${order} C(${n}, ${k})`);
      });
    }
    row = [1n, ...row.slice(1).map((value, i) => value + row[i]), 1n];
  }
});

test("multi-activation Glimpse and late synergy odds retain their original weights", () => {
  const odds = glimpseAdjustedOdds(60, 4, 6, 8, 3, false, 2);
  assert.equal(odds.natural, 0.4448204087073323);
  assert.equal(odds.setup, 0.09505532865353754);
  assert.equal(odds.combined, 0.5398757373608698);
  assert.equal(probabilityAtLeast(60, 4, 37, 3), 0.5019225445261312);
});
