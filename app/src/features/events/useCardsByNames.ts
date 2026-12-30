import { indexDeckCards } from "../../lib/deckCardLookup";
import { useMemo } from "react";
import type { Card } from "@gatcg/shared";
import { useCardCatalog } from "../cards/useCardCatalog";

export function useCardsByNames(names: string[]): Map<string, Card> {
  const cards = useCardCatalog();
  const key = JSON.stringify(names);
  return useMemo(() => {
    return indexDeckCards(cards, JSON.parse(key) as string[]);
  }, [cards, key]);
}
