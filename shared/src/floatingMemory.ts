import type { Card } from "./api-types.js";
import type { AnalyticsLine as NamedLine } from "./fixtureResources.js";

export interface FloatingMemoryStats {
  /** Cards with an unconditional **Floating Memory** keyword – always counts. */
  base: number;
  /** Cards where Floating Memory is gated behind "[Class Bonus]" or a specific champion's name (e.g. "[Vanitas Bonus]") – counted only when the deck's own champion/class satisfies it. */
  classBonus: number;
}

/**
 * Floating Memory (rules.gatcg.com/game-mechanics/game-mechanics-playing-cards/playing-cards-costs-and-memory):
 * "While paying for a memory cost, you may banish this card from your graveyard to pay for 1 of
 * that cost." Printed on cards as a bare `**Floating Memory**` keyword, sometimes gated behind a
 * bracketed condition – `[Class Bonus]` (card's class matches the champion's class) or a specific
 * champion's name (`[Vanitas Bonus]`). A few instances are gated behind in-game state instead
 * (`[Level 2+]`, `[Sheen 6+]`) – those aren't derivable from a static decklist, so they're
 * deliberately left uncounted rather than guessed at.
 */
const FLOATING_MEMORY_RE = /(\[([^\]]+)\](?:\*\*)?\s*)?\*\*Floating Memory\*\*/g;

export function computeFloatingMemory(
  lines: NamedLine[],
  cardsByName: ReadonlyMap<string, Card>,
  championName: string | null,
  championClasses: string[],
): FloatingMemoryStats {
  let base = 0;
  let classBonus = 0;

  for (const line of lines) {
    const card = cardsByName.get(line.name);
    if (!card?.effect) continue;

    FLOATING_MEMORY_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FLOATING_MEMORY_RE.exec(card.effect)) !== null) {
      const condition = match[2];
      if (!condition) {
        base += line.quantity;
      } else if (condition === "Class Bonus") {
        if (card.classes.some((c) => championClasses.includes(c))) classBonus += line.quantity;
      } else if (condition.endsWith(" Bonus")) {
        const name = condition.slice(0, -" Bonus".length);
        if (name === championName) classBonus += line.quantity;
      }
    }
  }

  return { base, classBonus };
}
