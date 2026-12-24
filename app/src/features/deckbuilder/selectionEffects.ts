import type { Card } from "@gatcg/shared";
import { parseSelectionTarget, scavengeEffects } from "../../lib/keywordForecast";

export type Pool = { label: string; matches: (card: Card) => boolean };
export type Selection = {
  kind: "Scavenge" | "Look" | "Reveal" | "Memory";
  amount: number;
  pool?: Pool;
  variable?: boolean;
  payoff?: { label: string; multiplier: number; cap?: number };
};

const amounts = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const animal: Pool = { label: "Animal or Beast", matches: c => c.subtypes.some(t => t === "ANIMAL" || t === "BEAST") };
const wind: Pool = { label: "Wind", matches: c => c.elements.includes("WIND") };
const reviewed = new Map<string, Selection>([
  ["Scout the Land", { kind: "Look", amount: 4 }],
  ["Blissful Calling", { kind: "Look", amount: 5, pool: animal }],
  ["Rally the Peasants", { kind: "Look", amount: 6, pool: { label: "Human", matches: c => c.subtypes.includes("HUMAN") } }],
  ["Kind Beastcaller", { kind: "Look", amount: 5, pool: { label: "Animal or Beast ally", matches: c => animal.matches(c) && c.types.includes("ALLY") } }],
  ["Gather Slimes", { kind: "Reveal", amount: 5, pool: { label: "Slime ally", matches: c => c.subtypes.includes("SLIME") && c.types.includes("ALLY") },
    payoff: { label: "recovery", multiplier: 1 } }],
  ["Advent of the Stormcaller", { kind: "Reveal", amount: 3, variable: true, pool: { label: "Arcane", matches: c => c.elements.includes("ARCANE") },
    payoff: { label: "damage if all matches banished", multiplier: 2 } }],
  ["Veiling Breeze", { kind: "Memory", amount: 3, variable: true, pool: wind,
    payoff: { label: "prevention per damage event", multiplier: 1 } }],
  ["Fractal of Refreshment", { kind: "Memory", amount: 3, variable: true, pool: { label: "Water", matches: c => c.elements.includes("WATER") },
    payoff: { label: "cards exchanged", multiplier: 1, cap: 3 } }],
]);

export function selectionEffects(card: Card, subtypes: ReadonlySet<string>): Selection[] {
  const preset = reviewed.get(card.name);
  if (preset) return [preset];
  const text = (card.effect ?? "").replaceAll("*", "");
  const effects: Selection[] = scavengeEffects(text, subtypes).map(({ amount, variable, target }) =>
    ({ kind: "Scavenge", amount, variable, pool: target }));
  const match = text.match(/look at the top (\w+) cards of your deck\. (?:You may )?reveal (an? [^.]+?) from among them/i);
  if (match) {
    const amount = amounts.indexOf(match[1].toLowerCase());
    const pool = parseSelectionTarget(match[2], subtypes);
    if (amount > 0 && pool) effects.push({ kind: "Look", amount, pool });
  }
  return effects;
}
