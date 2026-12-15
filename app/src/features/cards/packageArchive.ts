import { cardLegalityStatus, type Card, type SavedCardPackage } from "@gatcg/shared";

/** Match the Standard legality convention used by historical archetypes. */
export function packageBannedCards(
  pkg: Pick<SavedCardPackage, "cards">,
  cardsByName: ReadonlyMap<string, Pick<Card, "legality">>,
): string[] {
  return pkg.cards.filter((name) => cardLegalityStatus(cardsByName.get(name), "STANDARD") === "banned");
}
