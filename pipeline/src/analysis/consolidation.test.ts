import { test } from "node:test";
import assert from "node:assert/strict";
import { completeGroups, similarity } from "./consolidation.js";

test("similarity reduces shared staple influence equally on both lists", () => {
  const a = new Map([[1,4],[2,2]]);
  const b = new Map([[1,4],[3,2]]);
  assert.equal(similarity(a,b),0.5);
  assert.equal(similarity(a,b,new Set([1])),0.2);
  assert.equal(similarity(b,a,new Set([1])),0.2);
  assert.equal(similarity(new Map(),new Map()),0);
});

test("an unconfirmed pair blocks a transitive merge", () => {
  const ab = { left: "a", right: "b", adjusted: 0.71 };
  const bc = { left: "b", right: "c", adjusted: 0.82 };
  const ac = { left: "a", right: "c", adjusted: 0.64 };
  assert.deepEqual(completeGroups([ab,bc]), [["b","c"]]);
  assert.deepEqual(completeGroups([bc,ab]), [["b","c"]]);
  assert.deepEqual(completeGroups([bc,ab,ac]), [["a","b","c"]]);
});
