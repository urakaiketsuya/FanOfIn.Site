import { useMemo } from "react";
import type { SecretChampion } from "@gatcg/shared";
import { useSecretChampionDecks } from "../champions/secretChampionData";

export function useSearchSecretChampions(enabled = true) {
  const { data: triskit } = useSecretChampionDecks("Triskit", enabled);
  const { data: luBu } = useSecretChampionDecks("Lu Bu", enabled);
  return useMemo(() => {
    const byDeck = new Map<string, SecretChampion>();
    for (const deck of triskit?.cards.decks ?? []) byDeck.set(deck.deckId, "Triskit");
    for (const deck of luBu?.cards.decks ?? []) byDeck.set(deck.deckId, "Lu Bu");
    return byDeck;
  }, [triskit, luBu]);
}
