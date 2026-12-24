import type { Card } from "@gatcg/shared";
import { benefitsFromEmpower, extractConsumedSubtypes, extractConsumedTokens, extractProducedSubtypes, extractProducedTokens, extractsEmpowerGrant, tokenSubtypesByName } from "../../lib/cardIntent";

/** `section` is optional for callers that already pass Main-only lines. When present, only Main
 * lines enter draw/reveal math: Material and sideboard cards are not shuffled into the deck. */
export interface SynergyLine { name: string; quantity: number; section?: "main" | "material" | "sideboard" }
export interface ReadinessCheckpoint { key: "opening" | "early" | "mid" | "late"; label: string; seen: number; probability: number }
export interface ReadinessCurvePoint { seen: number; probability: number }
export interface SynergyReadiness {
  key: string; label: string; required: number; payoffCards: SynergyLine[]; payoffCopies: number;
  enablerCards: SynergyLine[]; enablerCopies: number; deckSize: number; checkpoints: ReadinessCheckpoint[]; curve: ReadinessCurvePoint[]; probabilityByTen: number;
  targetEnablers: number; status: "Reliable" | "Playable" | "Fragile" | "Unlikely";
  confidence: "Verified template" | "Parsed template"; note: string; competingPayoffCopies: number;
  recommendations: string[];
}
export interface DependencyReadiness {
  key: string; label: string; kind: "Token" | "Subtype" | "Empower"; producerCopies: number; consumerCopies: number;
  producers: SynergyLine[]; consumers: SynergyLine[]; deckSize: number; producerCurve: ReadinessCurvePoint[];
  status: "Supported" | "Thin" | "Missing support";
  confidence: "Validated pattern" | "Experimental pattern"; note: string; recommendations: string[];
}

const BASIC_ELEMENTS = new Set(["NORM", "FIRE", "WATER", "WIND"]);
// `(\d+|X)` – some real cards (e.g. Cauterizing Seraphim, "**Advanced Imbue X**") use a
// player-chosen X instead of a fixed digit; see `magnitudeOf` for how that's handled.
const ADVANCED_IMBUE_RE = /\*\*Advanced Imbue (\d+|X)\*\*/i;
const NAMED_IMBUE_RE = /\*\*([A-Za-z]+(?:\s*&\s*[A-Za-z]+)?) Imbue (\d+|X)\*\*/i;
const PLAIN_IMBUE_RE = /\*\*Imbue (\d+|X)\*\*/i;
const CHECKPOINTS = [
  { key: "opening", label: "Opening", seen: 7 }, { key: "early", label: "Early", seen: 10 },
  { key: "mid", label: "Mid", seen: 15 }, { key: "late", label: "Late", seen: 20 },
] as const;
const CURVE_MAX_SEEN = 25;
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
function readinessStatus(p: number): SynergyReadiness["status"] {
  return p >= 0.8 ? "Reliable" : p >= 0.65 ? "Playable" : p >= 0.45 ? "Fragile" : "Unlikely";
}
function targetFor(deckSize: number, seen: number, required: number): number {
  for (let n = required; n <= deckSize; n++) if (probabilityAtLeast(deckSize, n, seen, required) >= 0.8) return n;
  return deckSize;
}

type Requirement = { label: string; required: number; elements: Set<string> | "advanced"; confidence: SynergyReadiness["confidence"]; note: string };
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
function legalCandidate(card: Card, identity: ReadonlySet<string>): boolean {
  if (card.types.includes("CHAMPION") || card.legality?.STANDARD?.limit === 0) return false;
  const colored = card.elements.filter((value) => value !== "NORM");
  return colored.length === 0 || colored.every((value) => identity.has(value));
}
function candidates(catalog: Iterable<Card>, lines: SynergyLine[], identity: ReadonlySet<string>, predicate: (card: Card) => boolean, preferred: readonly string[]): string[] {
  const placed = new Set(lines.map((line) => line.name));
  const rank = new Map(preferred.map((name, index) => [name, index]));
  return Array.from(catalog).filter((card) => !placed.has(card.name) && legalCandidate(card, identity) && predicate(card))
    .sort((a, b) => (rank.get(a.name) ?? 1e9) - (rank.get(b.name) ?? 1e9) || a.name.localeCompare(b.name))
    .slice(0, 3).map((card) => card.name);
}

export function computeSynergyReadiness(lines: SynergyLine[], cards: Map<string, Card>, catalog: Iterable<Card> = cards.values(), identity: ReadonlySet<string> = new Set(), preferred: readonly string[] = []): SynergyReadiness[] {
  // Materialized once – `catalog` is frequently a live, single-use Map iterator
  // (`cards.values()`), and `candidates()` below is called once per group in the `.map()` further
  // down. Passing the raw iterable to more than one of those calls silently exhausts it after the
  // first, leaving every later group's `recommendations` empty (a real bug, caught live: a
  // build with 2+ under-supported synergy groups only ever got real recommendations for the first).
  const catalogArray = Array.from(catalog);
  const mainLines = lines.filter((line) => line.section !== "material" && line.section !== "sideboard");
  const groups = new Map<string, { requirement: Requirement; payoffs: SynergyLine[] }>();
  for (const line of mainLines) {
    const card = cards.get(line.name);
    if (!card) continue;
    const requirement = parseImbue(card);
    if (!requirement) continue;
    const elementKey = requirement.elements === "advanced" ? "advanced" : Array.from(requirement.elements).sort().join("+");
    const key = `${elementKey}:${requirement.required}`;
    const group = groups.get(key) ?? { requirement, payoffs: [] };
    group.payoffs.push(line); groups.set(key, group);
  }
  const entries = Array.from(groups.entries());
  const deckSize = Math.max(60, mainLines.reduce((sum, line) => sum + line.quantity, 0));
  return entries.map(([key, group]) => {
    // The card bearing Imbue is paid from Material/reserve, not revealed from the shuffled Main
    // deck. Even when another copy happens to appear in a line list, it cannot pay its own
    // requirement; only other Main-deck cards are eligible reveals.
    const payoffNames = new Set(group.payoffs.map((line) => line.name));
    const enablerCards = mainLines.filter((line) => !payoffNames.has(line.name) && isEnabler(cards.get(line.name), group.requirement));
    const enablerCopies = enablerCards.reduce((sum, line) => sum + line.quantity, 0);
    const checkpoints = CHECKPOINTS.map((point) => ({ ...point, probability: probabilityAtLeast(deckSize, enablerCopies, point.seen, group.requirement.required) }));
    const curve: ReadinessCurvePoint[] = Array.from({ length: Math.min(deckSize, CURVE_MAX_SEEN) }, (_, i) => {
      const seen = i + 1;
      return { seen, probability: probabilityAtLeast(deckSize, enablerCopies, seen, group.requirement.required) };
    });
    const probabilityByTen = checkpoints[1].probability;
    const competingPayoffCopies = entries.reduce((sum, [otherKey, other]) => otherKey === key ? sum : sum + (mainLines.some((line) => isEnabler(cards.get(line.name), group.requirement) && isEnabler(cards.get(line.name), other.requirement)) ? other.payoffs.reduce((n, payoff) => n + payoff.quantity, 0) : 0), 0);
    return { key, label: group.requirement.label, required: group.requirement.required, payoffCards: group.payoffs,
      payoffCopies: group.payoffs.reduce((sum, payoff) => sum + payoff.quantity, 0), enablerCards, enablerCopies, deckSize, checkpoints, curve,
      probabilityByTen, targetEnablers: targetFor(deckSize, 10, group.requirement.required), status: readinessStatus(probabilityByTen),
      confidence: group.requirement.confidence, note: group.requirement.note, competingPayoffCopies,
      recommendations: probabilityByTen < 0.8 ? candidates(catalogArray, mainLines, identity, (card) => isEnabler(card, group.requirement), preferred) : [] };
  }).sort((a, b) => a.probabilityByTen - b.probabilityByTen);
}

type Group = Omit<DependencyReadiness, "producerCopies" | "consumerCopies" | "deckSize" | "producerCurve" | "status" | "recommendations">;
export function computeDependencyReadiness(lines: SynergyLine[], cards: Map<string, Card>, catalog: Iterable<Card> = cards.values(), identity: ReadonlySet<string> = new Set(), preferred: readonly string[] = []): DependencyReadiness[] {
  // Materialized once and reused for every `candidates()` call below (see the matching comment in
  // computeSynergyReadiness) – `catalog` is frequently a live, single-use Map iterator, and this
  // function already needed one full pass over it (for `knownSubtypes`) before any `candidates()`
  // call ever ran, which silently exhausted it before recommendations were ever computed.
  const allCards = Array.from(catalog);
  const activeLines = lines.filter((line) => line.section !== "sideboard");
  const mainLines = activeLines.filter((line) => line.section !== "material");
  const knownSubtypes = new Set(allCards.flatMap((card) => card.subtypes.map((value) => value.toLowerCase())));
  const tokenSubtypes = tokenSubtypesByName(allCards);
  const groups = new Map<string, Group>();
  const ensure = (key: string, make: () => Group) => { const group = groups.get(key) ?? make(); groups.set(key, group); return group; };
  for (const line of activeLines) {
    const card = cards.get(line.name); if (!card) continue;
    // A "Summon"/"sacrifice" capture whose name IS a real subtype (e.g. "sacrifice any amount of
    // Fractals") is a tribal-category reference, not a distinct named token – skip it here so it's
    // handled once, correctly, by the Subtype track below. Without this, real cards like Burst
    // Asunder ("sacrifice any amount of Fractals") formed a phantom `token:fractal` group with real
    // consumers but zero producers (every producer actually summons "Core Fractal", a different
    // name), which read as "Fractal token economy: Missing support" even in decks running Fractal
    // cards – the correct, fully-populated Subtype group existed but was masked by the exclusion
    // this replaces (see the removed `consumedTokenNames` check below).
    for (const token of extractConsumedTokens(card)) {
      if (knownSubtypes.has(token)) continue;
      ensure(`token:${token}`, () => ({ key: `token:${token}`, label: `${token} token economy`, kind: "Token", producers: [], consumers: [], confidence: "Validated pattern", note: "Compares copies that summon this token with copies that sacrifice it." })).consumers.push(line);
    }
    for (const token of extractProducedTokens(card)) {
      if (knownSubtypes.has(token)) continue;
      ensure(`token:${token}`, () => ({ key: `token:${token}`, label: `${token} token economy`, kind: "Token", producers: [], consumers: [], confidence: "Validated pattern", note: "Compares copies that summon this token with copies that sacrifice it." })).producers.push(line);
    }
    for (const [subtype, tier] of extractConsumedSubtypes(card, knownSubtypes)) ensure(`subtype:${subtype}`, () => ({ key: `subtype:${subtype}`, label: `${subtype} support`, kind: "Subtype", producers: [], consumers: [], confidence: tier === "validated" ? "Validated pattern" : "Experimental pattern", note: "Compares cards carrying this subtype with effects that explicitly require it." })).consumers.push(line);
    if (extractsEmpowerGrant(card)) ensure("empower", () => ({ key: "empower", label: "Empower package", kind: "Empower", producers: [], consumers: [], confidence: "Validated pattern", note: "Compares Empower grants with Spells whose damage scales with champion level." })).producers.push(line);
    if (benefitsFromEmpower(card)) ensure("empower", () => ({ key: "empower", label: "Empower package", kind: "Empower", producers: [], consumers: [], confidence: "Validated pattern", note: "Compares Empower grants with Spells whose damage scales with champion level." })).consumers.push(line);
  }
  for (const group of groups.values()) if (group.kind === "Subtype") {
    const subtype = group.key.slice(8);
    // Extended past a card's own printed subtypes to cover a card whose only tie to this tribe is
    // summoning a token of it (e.g. Cryogenic Ritual never carries the FRACTAL subtype itself, but
    // "Summon a Core Fractal token" puts a real Fractal object into play) – see
    // `extractProducedSubtypes`'s own doc comment.
    for (const line of activeLines) {
      const card = cards.get(line.name);
      if (card && extractProducedSubtypes(card, tokenSubtypes).has(subtype)) group.producers.push(line);
    }
  }
  const deckSize = Math.max(60, mainLines.reduce((sum, line) => sum + line.quantity, 0));
  return Array.from(groups.values()).filter((group) => group.consumers.length > 0).map((group) => {
    const producerCopies = group.producers.reduce((sum, line) => sum + line.quantity, 0);
    const materialProducerCopies = group.producers.filter((line) => line.section === "material").reduce((sum, line) => sum + line.quantity, 0);
    const drawableProducerCopies = group.producers.filter((line) => line.section !== "material").reduce((sum, line) => sum + line.quantity, 0);
    const consumerCopies = group.consumers.reduce((sum, line) => sum + line.quantity, 0);
    // Chance of having drawn at least 1 producer copy by a given number of cards seen – same
    // hypergeometric math Synergy readiness uses, just "need >=1" instead of an Imbue-style
    // required count, and framed as sequencing ("have I found a producer yet") rather than a
    // reveal-and-count check.
    const producerCurve: ReadinessCurvePoint[] = Array.from({ length: Math.min(deckSize, CURVE_MAX_SEEN) }, (_, i) => {
      const seen = i + 1;
      return { seen, probability: materialProducerCopies > 0 ? 1 : probabilityAtLeast(deckSize, drawableProducerCopies, seen, 1) };
    });
    const predicate = (card: Card) => group.kind === "Token" ? extractProducedTokens(card).has(group.key.slice(6)) : group.kind === "Subtype" ? extractProducedSubtypes(card, tokenSubtypes).has(group.key.slice(8)) : extractsEmpowerGrant(card);
    return { ...group, producerCopies, consumerCopies, deckSize, producerCurve,
      status: producerCopies === 0 ? "Missing support" as const : producerCopies < consumerCopies ? "Thin" as const : "Supported" as const,
      recommendations: producerCopies < consumerCopies ? candidates(allCards, activeLines, identity, predicate, preferred) : [] };
  }).sort((a, b) => ({ "Missing support": 0, Thin: 1, Supported: 2 })[a.status] - ({ "Missing support": 0, Thin: 1, Supported: 2 })[b.status] || a.label.localeCompare(b.label));
}
