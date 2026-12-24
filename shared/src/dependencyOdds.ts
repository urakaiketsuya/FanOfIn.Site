import type { Card } from "./api-types.js";
import type { AnalyticsDeck } from "./fixtureResources.js";
import { reportAccess } from "./packageAccessReport.js";
import { benefitsFromEmpower, extractsEmpowerGrant } from "./empower.js";

type Member = { name: string; quantity: number; material: boolean; value: number };
export type Dependency = {
  kind: "Prepare" | "Empower" | "Load";
  title: string;
  size: number;
  threshold: number;
  targets: Member[];
  support: Member[];
};

const counters = new Map([["a", 1], ["one", 1], ["two", 2], ["three", 3]]);
const families = ["Aetherwing", "Gun", "Bow", "Ranger"];

function loadsInto(card: Card, text: string, family: string) {
  if (family === "Aetherwing" && card.subtypes.includes("AETHERCHARGE") && /\bAethercalling\b/i.test(text)) return true;
  // Quoted grants such as Cometary Vantage load another card.
  const normalized = text.replaceAll(card.name, "CARDNAME").replace("load it into", "load CARDNAME into");
  return new RegExp(`\\bload CARDNAME(?: and up to two fire element Aethercharge cards from your graveyard)? into (?:an? |target )?(?:unloaded )?${family} weapon\\b`, "i").test(normalized);
}

export function dependencies(deck: AnalyticsDeck, cards: Map<string, Card>): Dependency[] {
  const size = deck.main.reduce((n, line) => n + line.quantity, 0);
  const lines = [deck.main, deck.material].flatMap((section, index) =>
    section.filter(line => line.quantity > 0).map(line => ({ ...line, material: index === 1, value: 1 })));
  if (!size || lines.some(line => !cards.has(line.name))) return [];
  const prepare = new Map<number, Member[]>();
  const generators: Member[] = [];
  const spells: Member[] = [];
  const grants: Member[] = [];
  const loads: Dependency[] = families.map(family => ({
    kind: "Load", title: `Load · ${family}`, size, threshold: 1, targets: [], support: [],
  }));
  for (const line of lines) {
    const card = cards.get(line.name)!;
    const text = (card.effect ?? "").replaceAll("*", "");
    const cost = Number(text.match(/\bPrepare ([1-4])\b/i)?.[1]);
    if (cost) {
      const group = prepare.get(cost) ?? [];
      group.push(line);
      prepare.set(cost, group);
    }
    const grant = text.match(/\bput (a|one|two|three) preparation counters? on your champion\b/i);
    if (grant) generators.push({ ...line, value: counters.get(grant[1].toLowerCase())! });
    if (benefitsFromEmpower(card)) spells.push(line);
    if (extractsEmpowerGrant(card) || /\bempower (?:\d+|X)\b/i.test(text)) grants.push(line);
    families.forEach((family, index) => {
      if (loadsInto(card, text, family)) loads[index].targets.push(line);
      if (card.types.includes("WEAPON") && card.subtypes.includes(family.toUpperCase())) loads[index].support.push(line);
    });
  }
  const result: Dependency[] = [];
  for (const [threshold, targets] of prepare) {
    result.push({ kind: "Prepare", title: `Prepare ${threshold}`, size, threshold, targets, support: generators });
  }
  if (grants.length) result.push({ kind: "Empower", title: "Empower", size, threshold: 1, targets: spells, support: grants });
  result.push(...loads.filter(group => group.targets.length));
  // Each resolving card may fill only one role. Keep the target role for dual-purpose cards.
  return result.map(group => ({ ...group, support: group.support.filter(s => !group.targets.some(t => t.name === s.name)) }));
}

function choose(n: number, k: number) {
  if (k < 0 || k > n) return 0;
  let value = 1;
  for (let i = 1; i <= Math.min(k, n - k); i++) value = value * (n - i + 1) / i;
  return value;
}

// Count only failing hands. At Prepare 4 these contain at most three generators.
function enough(size: number, seen: number, counts: number[], need: number) {
  if (need <= 0) return 1;
  const total = counts.reduce((a, b) => a + b, 0);
  if (need === 1) return reportAccess(size, total, seen);
  const misses = (index: number, left: number, limit: number): number => {
    if (index === counts.length) return choose(size - total, left);
    let sum = 0;
    for (let n = 0; n <= Math.min(counts[index], left) && n * (index + 1) < limit; n++) {
      sum += choose(counts[index], n) * misses(index + 1, left - n, limit - n * (index + 1));
    }
    return sum;
  };
  return Math.max(0, 1 - misses(0, seen, need) / choose(size, seen));
}

export type DependencyState = { seen: number; ready: number; materialTarget: boolean; goal: number };

export function dependencyOdds(group: Dependency, state: DependencyState) {
  const { size } = group;
  const targets = group.targets.reduce((n, line) => n + (line.material ? 0 : line.quantity), 0);
  const counts = [0, 0, 0];
  for (const line of group.support) if (!line.material) counts[line.value - 1] += line.quantity;
  const need = group.threshold - state.ready;
  // The shortest possible successful draw takes the highest-value sources first.
  // The longest failure takes all non-sources, then the cheapest sources below the threshold.
  let deficit = need;
  let shortest = Number(!state.materialTarget);
  let longestMiss = size - counts.reduce((a, b) => a + b, 0);
  let budget = need - 1;
  for (let i = counts.length - 1; i >= 0 && deficit > 0; i--) {
    const copies = Math.min(counts[i], Math.ceil(deficit / (i + 1)));
    shortest += copies;
    deficit -= copies * (i + 1);
  }
  for (let i = 0; i < counts.length && budget > 0; i++) {
    const copies = Math.min(counts[i], Math.floor(budget / (i + 1)));
    longestMiss += copies;
    budget -= copies * (i + 1);
  }
  const guaranteed = Math.max(state.materialTarget ? 0 : size - targets + 1, need <= 0 ? 0 : longestMiss + 1);
  const at = (seen: number) => {
    const target = state.materialTarget ? 1 : reportAccess(size, targets, seen);
    const support = enough(size, seen, counts, need);
    // Conditional on missing every target, all draws come from the smaller pool.
    const supportOnly = target === 1 ? 0 : (1 - target) * enough(size - targets, seen, counts, need);
    const both = deficit > 0 || seen < shortest ? 0 : Math.max(0, Math.min(target, support - supportOnly));
    return { both, guaranteed: seen >= guaranteed, targetOnly: target - both, supportOnly };
  };
  if (state.goal === 100) {
    return { ...at(Math.min(state.seen, size)), minimum: guaranteed > size ? null : guaranteed };
  }
  let low = 0, high = size + 1;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (at(mid).both + 1e-12 >= state.goal / 100) high = mid;
    else low = mid + 1;
  }
  return { ...at(Math.min(state.seen, size)), minimum: low > size ? null : low };
}
