import type { AnalyticsDeck, Card } from "@gatcg/shared";
import { fixedGlimpseValue } from "./glimpseOdds";
import { isEnabler, parseImbue, probabilityAtLeast } from "./synergyReadiness";

import { selectionEffects, type Pool, type Selection } from "./selectionEffects";

const wind: Pool = { label: "Wind", matches: card => card.elements.includes("WIND") };
const reveals = new Map<string, Pool>([
  ["Fairy Whispers", wind], ["Parcenet, Royal Maid", wind], ["Windpiercer", wind],
  ["Aetheric Calibration", { label: "Aethercharge", matches: card => card.subtypes.includes("AETHERCHARGE") }],
  ["Alice, Whim's Monarch", { label: "Chessman", matches: card => card.subtypes.includes("CHESSMAN") }],
  ["Allen, Beast Beckoner", { label: "Harmony or Melody", matches: card => card.subtypes.some(t => t === "HARMONY" || t === "MELODY") }],
]);

export type KeywordSource = {
  card: Card;
  size: number;
  targets: { name: string; quantity: number }[];
  pool?: Pool;
  kind: "Glimpse" | "Imbue" | Selection["kind"];
  payoff?: Selection["payoff"];
  amount: number;
  variable: boolean;
};

export function keywordSources(deck: AnalyticsDeck, cards: Map<string, Card>): KeywordSource[] {
  const main = new Map<string, number>();
  for (const { name, quantity } of deck.main) {
    if (!cards.has(name)) return [];
    main.set(name, (main.get(name) ?? 0) + quantity);
  }
  const sources: KeywordSource[] = [];
  const subtypes = new Set<string>();
  for (const card of cards.values()) for (const subtype of card.subtypes) subtypes.add(subtype.toUpperCase());
  const others = [...deck.material, ...(deck.song ?? [])].filter(line => line.quantity > 0);
  for (const name of new Set([...main.keys(), ...others.map(line => line.name)])) {
    const card = cards.get(name);
    if (!card) continue;
    const effect = (card.effect ?? "").replaceAll("*", "");
    const variable = /\bglimpse\s+(?:\d+\s*\+\s*)?(?:X|LV)\b/i.test(effect) && name !== "Orbiting Cosmos";
    const fixed = fixedGlimpseValue({ ...card, effect });
    const requirement = parseImbue(card, true);
    const effects = selectionEffects(card, subtypes);
    if (!effects.length && !variable && !fixed && !requirement) continue;
    const targets = Array.from(main, ([target, copies]) => ({
      name: target, quantity: copies - Number(name === target),
    })).filter(line => line.quantity > 0).sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    const size = targets.reduce((n, line) => n + line.quantity, 0);
    if (!size) continue;
    for (const selection of effects) sources.push({ card, size, targets, ...selection, variable: Boolean(selection.variable) });
    if (fixed || variable) sources.push({
      card, size, targets, kind: "Glimpse", amount: variable ? 1 : fixed,
      variable, pool: reveals.get(name),
    });
    if (requirement) sources.push({
      card, size, targets, kind: "Imbue", amount: requirement.required,
      variable: requirement.label.includes("Imbue X"),
      pool: {
        label: requirement.elements === "advanced" ? "Advanced" : [...requirement.elements].join(" / "),
        matches: candidate => isEnabler(candidate, requirement),
      },
    });
  }
  return sources;
}

// Condition on the source already being available. Each miss is bottomed before
// the next inspection. Only the final top card gets a blind chance to hit.
type Scenario =
  | { kind: Selection["kind"]; amount: number; threshold: number }
  | { kind: "Glimpse"; amount: number; activations: number }
  | { kind: "Imbue"; amount: number; hand: number; cost: number };

export function keywordOdds(size: number, matches: number, goal: number, scenario: Scenario) {
  const draws = scenario.kind === "Glimpse"
    ? Math.min(size, scenario.amount * scenario.activations + 1)
    : Math.min(size, scenario.kind === "Imbue" ? scenario.hand : scenario.amount);
  const required = scenario.kind === "Glimpse" ? 1 : scenario.kind === "Imbue" ? scenario.amount : scenario.threshold;
  const payable = scenario.kind !== "Imbue" || (scenario.cost >= required && draws >= scenario.cost);
  return thresholdOdds(size, matches, draws, required, goal, payable);
}

export function thresholdOdds(size: number, matches: number, draws: number, required: number, goal: number, payable = true) {
  if (!payable) return { chance: 0, minimum: null };
  if (required <= 0) return { chance: 1, minimum: 0 };
  const chance = (count: number) => probabilityAtLeast(size, count, draws, required);
  let low = 0, high = size + 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (chance(mid) + 1e-12 >= goal) high = mid;
    else low = mid + 1;
  }
  return { chance: chance(matches), minimum: low > size ? null : low };
}

// E[min(hits, cap)] equals the sum of the tail probabilities up to the cap.
export function averagePayoff(size: number, matches: number, amount: number, payoff: NonNullable<Selection["payoff"]>) {
  const draws = Math.min(amount, size);
  if (!size) return 0;
  if (!payoff.cap || payoff.cap >= draws) return draws * matches / size * payoff.multiplier;
  let mean = 0;
  for (let i = 1; i <= payoff.cap; i++) mean += probabilityAtLeast(size, matches, draws, i);
  return mean * payoff.multiplier;
}
export const formatOdds = (value: number) => value > 0.9995 && value < 1 - 1e-12 ? ">99.9%" : (value * 100).toFixed(1) + "%";
