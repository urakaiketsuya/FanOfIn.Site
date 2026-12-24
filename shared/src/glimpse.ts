import type { Card } from "./api-types.js";
/** Fixed Glimpse values only. Variable X/LV effects need game-state input and are not guessed. */
export function fixedGlimpseValue(card: Card | undefined): number {
  if (!card?.effect) return 0;
  let largest = 0;
  for (const match of card.effect.matchAll(/\bglimpse\s+(\d+)\b(?!\s*\+)/gi)) largest = Math.max(largest, Number(match[1]));
  return largest;
}
