import assert from "node:assert/strict";
import test from "node:test";
import { signedPercent } from "../src/lib/signedPercent";
import { points } from "../src/features/cards/winRatePresentation";

test("display signed changes at the original scale", () => {
  assert.equal(signedPercent(1.3), "+1.3%");
  assert.equal(signedPercent(-1.3), "−1.3%");
  assert.equal(points(.013), "+1.3%");
  assert.equal(points(-.013), "−1.3%");
  assert.equal(points(null), "Unavailable");
});

test("do not display a direction for rounded zero", () => {
  for (const value of [0, -0, 0.01, -0.01]) assert.equal(signedPercent(value), "0.0%");
});
