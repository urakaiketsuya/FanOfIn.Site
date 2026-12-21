import test from "node:test";
import assert from "node:assert/strict";
import { compareDecay, decayDay, decayWindow, swapGroups, type DeckCardIndexEntry, type DeckSighting } from "@gatcg/shared";
import { computeDecayData } from "./cardDecay.js";
import type { CardSignature } from "../cards/catalog.js";

function rows(n: number, rate: number, size = 100) {
  return Array.from({length:size}, (_, i) => ({
    day: 0, winRate: i < n ? rate : .5,
    cards: new Map([[i < n ? "A" : "B", 2]]),
  }));
}
test("identical adoption loss can imply opposite review signals", () => {
  const prior = decayWindow(rows(80, .5));
  const loss = compareDecay(prior, decayWindow(rows(20, 0)), "A")!;
  const win = compareDecay(prior, decayWindow(rows(20, 1)), "A")!;
  assert.equal(loss.decay, .75);
  assert.equal(loss.decline, .6);
  assert.equal(loss.recent.copies, 2);
  assert.equal(loss.label, "Potential liability");
  assert.equal(win.label, "Hidden gem");
  assert.ok(loss.priority > 0 && win.priority > 0);
});
test("suppress thin windows, weak baselines and missing comparison groups", () => {
  const prior = decayWindow(rows(50, .5));
  assert.equal(compareDecay(prior, decayWindow(rows(15, 1, 29)), "A"), null);
  assert.equal(compareDecay(decayWindow(rows(4, 1)), prior, "A"), null);
  for (const n of [0,9,91,100]) {
    const report = compareDecay(prior, decayWindow(rows(n, 1)), "A")!;
    assert.equal(report.recent.lift, null);
    assert.equal(report.priority, 0);
  }
  assert.deepEqual(swapGroups(rows(9,1), "A", "B").map(g => g.count), [0,9,91,0]);
});
test("UTC boundaries, build scope, replacements and sections use distinct samples", () => {
  const days = [180,179,90,89,0];
  const sightings: DeckSighting[] = [];
  const decks: DeckCardIndexEntry[] = [];
  for (const age of days) for (let i = 0; i < 30; i++) {
    const deckId = age + ":" + i;
    const eventDate = new Date((decayDay("2026-10-01") - age)*86400000 + (age === 90 ? 80000000 : 0)).toISOString();
    sightings.push({deckId,eventDate,format:"standard",wins:1,ties:0,losses:1,winRate:.5,championName:"C"} as DeckSighting);
    decks.push({deckId,main:[[i < (age >= 90 ? 20 : 10) ? 0 : 1,2]],material:[],sideboard:[[0,1]]});
  }
  const cards = ["A","B"].map(name => ({name,types:["ACTION"],subtypes:[],elements:["FIRE"],effect:"An identical long effect"} as unknown as CardSignature));
  const result = computeDecayData(sightings,decks,["A","B"],[{id:"c",name:"C",deckIds:decks.map(d=>d.deckId)} as Parameters<typeof computeDecayData>[3][number]],cards,"now");
  const scope = result.scopes.find(s => s.key === "build:c")!;
  assert.deepEqual([scope.prior, scope.recent],[60,60]);
  const a = scope.entries.find(e=>e.name==="A" && e.section==="main")!;
  assert.equal(a.decay,.5);
  assert.equal(a.replacement?.name,"B");
  assert.deepEqual(a.replacement?.groups.map(g=>g.count),[0,20,40,0]);
  assert.equal(a.history[1][0],null);
  assert.ok(scope.entries.every(e => e.section === "main"));
});


test("unequal groups with identical outcomes cannot produce a directional signal", () => {
  const equal = (n: number) => rows(n, 1, 110).map(row => ({ ...row, winRate: 1 }));
  const recent = equal(10);
  const report = compareDecay(decayWindow(equal(30)), decayWindow(recent), "A")!;
  assert.equal(report.recent.lift, 0);
  assert.equal(report.recent.withCard, report.recent.without);
  assert.equal(report.strong, false);
  assert.equal(report.priority, 0);
  const swaps = swapGroups(recent, "A", "B");
  assert.equal(swaps[1].rate, swaps[2].rate);
});
