import { createSharedLiveQuery } from "../../lib/sharedLiveQuery";
import { displayCatalog } from "../../lib/catalogSelectors";
import { readCachedCards } from "../../lib/db/cardCache";
import type { Card } from "@gatcg/shared";

const useCatalog = createSharedLiveQuery<Card[]>(readCachedCards, []);

/** All locally-cached cards, reactive to the sync writing more in as it runs. */
export function useCardCatalog(enabled = true): Card[] {
  const cards = useCatalog(enabled);
  return enabled ? displayCatalog(cards) : cards;
}
