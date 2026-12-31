import type { OmnidexDecklist } from '@gatcg/shared';
import { applyDeckQuantityChanges } from '../../../lib/deckChangePreview';

/** Synergy trials trim one copy. Ranked swaps replace the entire selected line. */
export function reviewSwapPreview(deck: OmnidexDecklist, removal: { cardName: string; section: keyof OmnidexDecklist; reason?: string }, addition: { cardName: string; section: keyof OmnidexDecklist; quantity: number }): OmnidexDecklist {
  const current = (name: string, section: keyof OmnidexDecklist) => (deck[section] ?? []).filter(line => line.card === name).reduce((sum, line) => sum + line.quantity, 0);
  return applyDeckQuantityChanges(deck, [
    { cardName: removal.cardName, section: removal.section, delta: removal.reason === 'synergy' ? -1 : -current(removal.cardName, removal.section) },
    { cardName: addition.cardName, section: addition.section, delta: addition.quantity - current(addition.cardName, addition.section) },
  ]);
}
