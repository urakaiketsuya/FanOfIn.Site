import { rankSignatureCards, resolveSignatures, type OmnidexDecklist, type SignatureSlots } from "@gatcg/shared";
import { badRequest } from "./errors";

export function deckSignatures(deck: OmnidexDecklist, champion: string | null, stored: string, format: string) {
  const ranked = rankSignatureCards(deck, champion, format).map(card => card.name);
  const pins: SignatureSlots = JSON.parse(stored ?? "[null,null]");
  for (const slot of [0, 1] as const) {
    if (!ranked.includes(pins[slot] ?? "")) pins[slot] = null;
  }
  const cards = resolveSignatures(ranked, pins).filter((name): name is string => name !== null);
  return { ranked, pins, cards };
}

export function validateSignatures(value: unknown, candidates: string[]): SignatureSlots {
  if (!Array.isArray(value) || value.length !== 2 ||
      value.some(name => name !== null && !candidates.includes(name)) ||
      (value[0] !== null && value[0] === value[1])) {
    throw badRequest("Choose distinct cards from the saved main deck.");
  }
  return [value[0], value[1]];
}
