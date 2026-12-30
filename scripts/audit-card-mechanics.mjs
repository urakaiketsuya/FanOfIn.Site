// Run from the repository root with node --import tsx scripts/audit-card-mechanics.mjs
import { readFileSync } from "node:fs";
import { mechanics } from "../app/src/lib/cardMechanics.ts";
import { effectRelatedCards } from "../app/src/lib/cardSimilarity.ts";

const { cards } = JSON.parse(readFileSync(new URL("../data/card-catalog.json", import.meta.url), "utf8"));
const patterns = cards.map(card => mechanics(card).patterns);
const groups = new Map();
const key = pattern => pattern.input + " → " + pattern.outcome;
for (const [index, entries] of patterns.entries()) {
  for (const entry of entries) {
    const group = groups.get(key(entry)) ?? new Set();
    group.add(cards[index]);
    groups.set(key(entry), group);
  }
}

// A pair must share an input and outcome. Limit the UI matcher to that
// candidate pool, retaining its exclusions of text and core matches.
let matched = 0;
let recommendations = 0;
let largest = 0;
for (const [index, entries] of patterns.entries()) {
  if (!entries.length) continue;
  const candidates = new Set(entries.flatMap(entry => [...groups.get(key(entry))]));
  const { concept } = effectRelatedCards(cards[index], [...candidates]);
  if (concept.length) matched++;
  recommendations += concept.length;
  largest = Math.max(largest, concept.length);
}
console.table({ catalog: cards.length, recognized: patterns.filter(p => p.length).length, matched, recommendations, largest });
console.table([...groups].sort((a, b) => b[1].size - a[1].size).slice(0, 15)
  .map(([pattern, group]) => ({ pattern, cards: group.size })));
if (process.argv.includes("--unrecognized")) {
  for (const [index, entries] of patterns.entries()) {
    if (!entries.length) console.log(cards[index].name, cards[index].effect_raw ?? "");
  }
}
