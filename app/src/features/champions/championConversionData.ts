import type { Card } from "@gatcg/shared";

export function championConversion(card: Card) {
  if (card.types.includes("CHAMPION")) return undefined;

  const championFace = card.editions.flatMap(edition => edition.other_orientations ?? [])
    .find(face => face.types.includes("CHAMPION"));
  if (championFace) return { name: championFace.name, image: championFace.edition.image, label: "Transforms into a champion" };

  // Match the card itself gaining the type, rather than an effect on an existing champion.
  const names = [card.name, card.name.split(",")[0], "CARDNAME", "this card", "this object"]
    .map(name => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const grantsChampionType = new RegExp(
    `(?:^|[.!?;:,]\\s*|\\n)\\s*(?:${names.join("|")})\\s+(?:becomes?|(?:is )?treated as|counts? as)\\s+(?:an?\\s+)?(?:unique\\s+)?champion\\b`,
    "i",
  );
  if ([card.effect, ...card.editions.map(edition => edition.effect)]
    .some(effect => effect && grantsChampionType.test(effect.replace(/[*_]/g, "")))) {
    return { name: card.name, image: undefined, label: "Becomes a champion" };
  }
}
