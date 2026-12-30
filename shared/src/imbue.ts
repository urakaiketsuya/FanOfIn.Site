import type { Card } from "./api-types.js";
const BASIC_ELEMENTS = new Set(["NORM", "FIRE", "WATER", "WIND"]);
// `(\d+|X)` – some real cards (e.g. Cauterizing Seraphim, "**Advanced Imbue X**") use a
// player-chosen X instead of a fixed digit; see `magnitudeOf` for how that's handled.
const ADVANCED_IMBUE_RE = /\*\*Advanced Imbue (\d+|X)\*\*/i;
const NAMED_IMBUE_RE = /\*\*([A-Za-z]+(?:\s*&\s*[A-Za-z]+)?) Imbue (\d+|X)\*\*/i;
const PLAIN_IMBUE_RE = /\*\*Imbue (\d+|X)\*\*/i;
/** X has no single fixed value – it's chosen by the player when the card is activated. 2 is the
 * representative middle magnitude among this card's own fixed-number siblings (Advanced Imbue
 * 1/2/3 all exist as real cards), used purely to give the probability math something concrete to
 * show rather than dropping the card from the section entirely. */
const VARIABLE_IMBUE_DEFAULT = 2;
function magnitudeOf(raw: string): { required: number; variable: boolean } {
  return raw.toUpperCase() === "X" ? { required: VARIABLE_IMBUE_DEFAULT, variable: true } : { required: Number(raw), variable: false };
}
function variableNote(base: string, variable: boolean, required: number): string {
  return variable
    ? `X is chosen when you activate this card – shown here assuming X=${required} for illustration, not a fixed requirement. ${base}`
    : base;
}

function choose(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i;
  return result;
}
export function probabilityAtLeast(deckSize: number, enablers: number, seen: number, required: number): number {
  if (deckSize <= 0 || required <= 0) return 0;
  const draws = Math.min(seen, deckSize);
  let probability = 0;
  for (let hits = required; hits <= Math.min(enablers, draws); hits++) {
    probability += (choose(enablers, hits) * choose(deckSize - enablers, draws - hits)) / choose(deckSize, draws);
  }
  return Math.min(1, probability);
}
export type Requirement = { label: string; required: number; elements: Set<string> | "advanced"; confidence: "Verified template" | "Parsed template"; note: string };
export function parseImbue(card: Card, includeNorm = false): Requirement | null {
  const effect = card.effect ?? "";
  const advanced = effect.match(ADVANCED_IMBUE_RE);
  if (advanced) {
    const { required, variable } = magnitudeOf(advanced[1]);
    return {
      label: variable ? `Advanced Imbue X (~${required})` : `Advanced Imbue ${required}`,
      required, elements: "advanced", confidence: variable ? "Parsed template" : "Verified template",
      note: variableNote("Requires advanced-element cards to be revealed while paying reserve costs.", variable, required),
    };
  }
  const named = effect.match(NAMED_IMBUE_RE);
  if (named && named[1].toLowerCase() !== "advanced") {
    const elements = new Set(named[1].split(/\s*&\s*/).map((value) => value.toUpperCase()));
    const { required, variable } = magnitudeOf(named[2]);
    const elementLabel = Array.from(elements).map((value) => value[0] + value.slice(1).toLowerCase()).join(" & ");
    return {
      label: variable ? `${elementLabel} Imbue X (~${required})` : `${elementLabel} Imbue ${required}`,
      required, elements, confidence: variable ? "Parsed template" : "Verified template",
      note: variableNote(`Requires ${Array.from(elements).join(" or ")} cards to be revealed while paying reserve costs.`, variable, required),
    };
  }
  const plain = effect.match(PLAIN_IMBUE_RE);
  const elements = new Set(card.elements.filter((value) => includeNorm || value !== "NORM"));
  if (!plain || !elements.size) return null;
  const { required, variable } = magnitudeOf(plain[1]);
  return {
    label: variable ? `Imbue X (~${required}) (${Array.from(elements).join("/")})` : `Imbue ${required} (${Array.from(elements).join("/")})`,
    required, elements, confidence: "Parsed template",
    note: variableNote("Uses the payoff card's printed element as the eligible Imbue element.", variable, required),
  };
}
export function isEnabler(card: Card | undefined, requirement: Requirement): boolean {
  if (!card) return false;
  return requirement.elements === "advanced"
    ? card.elements.some((value) => !BASIC_ELEMENTS.has(value))
    : card.elements.some((value) => requirement.elements !== "advanced" && requirement.elements.has(value));
}
