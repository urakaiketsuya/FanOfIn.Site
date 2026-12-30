import type { Card } from "./api-types.js";
import { supportedDrawEffect, type FixedDrawStep } from "./drawInfluence.js";

type Line = { name: string; quantity: number };
type Setup = { glimpse: number; steps: FixedDrawStep[] };

function actionSetup(card: Card): Setup | undefined {
  if (!card.types.includes("ACTION")) return;
  // Only independent, unconditional clauses. Never resolve the triggering song here.
  const text = (card.effect ?? "").replace(/\*\(.*?\)\*/gs, "").replace(/\*+/g, "").trim();
  const glimpse = Number(/^glimpse (\d+)\./i.exec(text)?.[1] ?? 0);
  const rest = text.replace(/^glimpse \d+\.\s*/i, "").split(/\s*\[/)[0].trim();
  if (glimpse && (!rest || rest === "Floating Memory")) return { glimpse, steps: [] };
  const draw = supportedDrawEffect({ types: card.types, effect: rest });
  if (draw && !draw.discard) return { glimpse, steps: draw.steps };
}

/** Prepare one shuffled sample at the checkpoint. Both arrays are owned by the caller.
 * Resolve hand draws before selecting the top of the deck for Scavenge. */
export function createForeseSetup(main: Line[], material: Line[], cards: Map<string, Card>,
  isTarget: (card: Card) => boolean) {
  const allen = material.some(l => l.quantity > 0 && l.name === "Allen, Beast Beckoner");
  const songs = new Set<string>(), targets = new Set<string>();
  const actions = new Map<string, Setup>();
  for (const { name, quantity } of main) {
    const card = cards.get(name);
    if (!card || quantity <= 0) continue;
    if (isTarget(card)) targets.add(name);
    if (card.subtypes.some(s => s === "MELODY" || s === "HARMONY")) {
      songs.add(name);
      continue;
    }
    const setup = actionSetup(card);
    if (setup) actions.set(name, setup);
  }
  if (!allen && !actions.size) return;
  return (hand: string[], library: string[]) => {
    const glimpse = (count: number, takeSong: boolean) => {
      const looked = library.splice(0, count);
      const song = takeSong ? looked.findIndex(name => songs.has(name)) : -1;
      if (song >= 0) hand.push(...looked.splice(song, 1));
      library.unshift(...looked.filter(name => targets.has(name)));
      library.push(...looked.filter(name => !targets.has(name)));
      // Allen still reveals the new top after bottoming all three.
      if (takeSong && song < 0 && songs.has(library[0])) hand.push(library.shift()!);
    };
    const pending: number[] = [];
    // Newly drawn actions can resolve once each. Memory never enters the hand.
    for (const name of hand) {
      const action = actions.get(name);
      if (!action) continue;
      if (!action.steps.length) {
        pending.push(action.glimpse);
        continue;
      }
      if (action.glimpse) {
        const looked = library.splice(0, action.glimpse);
        // Draw misses first, leaving targets behind for Scavenge.
        library.unshift(...looked.filter(n => !targets.has(n)), ...looked.filter(n => targets.has(n)));
      }
      for (const step of action.steps) {
        const drawn = library.splice(0, step.count);
        if (step.destination === "hand") hand.push(...drawn);
      }
    }
    if (allen) glimpse(3, true);
    for (const count of pending) glimpse(count, false);
  };
}
