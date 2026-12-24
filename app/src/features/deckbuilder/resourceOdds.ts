import type { Card } from "@gatcg/shared";
import { computeFloatingMemory } from "../../lib/deckIdentity";
import type { DelugeForecast, NamedLine } from "../../lib/keywordForecast";
import { averagePayoff, thresholdOdds } from "./keywordOdds";

export interface ResourcePool {
  kind: "Floating Memory" | "Reservable" | "Deluge";
  size: number;
  matches: number;
  cards: NamedLine[];
  deluge?: DelugeForecast;
}

// A standalone keyword or keyword list. Grants and conditional prose are excluded.
const reservable = /^(?:\*\*[^*\n]+\*\*,\s*)*\*\*Reservable\*\*/m;

export function resourcePools(main: NamedLine[], cards: Map<string, Card>, champion: string | null,
  classes: string[], forecasts: DelugeForecast[]): ResourcePool[] {
  const count = (lines: NamedLine[]) => lines.reduce((sum, line) => sum + line.quantity, 0);
  const size = count(main);
  if (!size || main.some(line => !cards.has(line.name))) return [];
  const pools: ResourcePool[] = [];
  const floating = main.filter(line => {
    const stats = computeFloatingMemory([line], cards, champion, classes);
    return stats.base + stats.classBonus > 0;
  });
  const reserve = main.filter(line => reservable.test(cards.get(line.name)?.effect ?? ""));
  if (floating.length) pools.push({ kind: "Floating Memory", cards: floating, size, matches: count(floating) });
  if (reserve.length) pools.push({ kind: "Reservable", cards: reserve, size, matches: count(reserve) });
  for (const deluge of forecasts) {
    const matches = main.filter(line => cards.get(line.name)?.elements.includes(deluge.element));
    const source = main.find(line => line.name === deluge.cardName);
    const remaining = size - Number(Boolean(source));
    if (remaining > 0) pools.push({
      kind: "Deluge", deluge, size: remaining,
      matches: count(matches) - Number(Boolean(source && matches.includes(source))),
      cards: [{ name: deluge.cardName, quantity: deluge.copies }],
    });
  }
  return pools;
}

export interface ResourceState {
  ready: number;
  spent: number;
  other: number;
  draws: number;
  cost: number;
  goal: number;
  preview?: number;
}

export function resourceOdds(pool: ResourcePool, state: ResourceState) {
  const ready = Math.min(state.ready, pool.matches);
  const spent = Math.min(state.spent, pool.matches - ready);
  const other = Math.min(state.other, pool.size - pool.matches);
  const remaining = pool.size - ready - spent - other;
  const actual = pool.matches - ready - spent;
  const matches = Math.min(state.preview ?? actual, remaining);
  const draws = Math.min(state.draws, remaining);
  const target = pool.deluge?.threshold ?? state.cost;
  const needed = Math.max(0, target - ready);
  const odds = thresholdOdds(remaining, matches, draws, needed, state.goal / 100);
  const baseline = thresholdOdds(remaining, actual, draws, needed, state.goal / 100).chance;
  const expected = Math.min(ready, target) + (needed ? averagePayoff(remaining, matches, draws,
    { label: pool.kind, multiplier: 1, cap: needed }) : 0);
  return { ...odds, ready, spent, other, remaining, actual, matches, draws, needed, target, baseline, expected };
}
