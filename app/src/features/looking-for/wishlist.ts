import { collectionLocationIndex, deckCardRequirements, locationCardKey, WISHLIST_PRIORITIES,
  type BinderItem, type Card, type CollectionEntry, type OmnidexDecklist, type WishlistPriority } from "@gatcg/shared";
import { isPreviewCard } from "../../lib/previewCards";

export function planDeckWants(deck: OmnidexDecklist, cards: Card[], collection: CollectionEntry[], items: BinderItem[]) {
  const catalog = new Map(cards.filter(card => !isPreviewCard(card)).map(card => [locationCardKey(card.name), card]));
  const inventory = collectionLocationIndex(collection, []);
  const wants = new Map<string, number>();
  for (const item of items) if (item.kind === "wanted") {
    wants.set(item.cardUuid, (wants.get(item.cardUuid) ?? 0) + item.quantity);
  }
  const skipped: string[] = [];
  const rows = [];
  for (const [key, { name, quantity: required }] of deckCardRequirements(deck)) {
    const card = catalog.get(key);
    if (!card || !Number.isSafeInteger(required) || required < 1 || required > 999) {
      skipped.push(name);
      continue;
    }
    const owned = inventory.get(card.uuid)?.owned ?? 0;
    const wanted = wants.get(card.uuid) ?? 0;
    const quantity = required - owned - wanted;
    if (quantity > 0) rows.push({ card, line: { cardUuid: card.uuid, required, owned, wanted, quantity } });
  }
  return { rows, skipped };
}

export function priorityRank(priority?: WishlistPriority) {
  return WISHLIST_PRIORITIES.indexOf(priority ?? "normal");
}

// Return only new selections. Existing caps and locally edited quantities take precedence.
export function unselectedWants(items: BinderItem[], quantities: Record<string, string>) {
  return items.flatMap(item => item.kind === "wanted" && item.quantity > 0 && !Object.hasOwn(quantities, item.id)
    ? [[item.id, String(item.quantity)] as const] : []);
}
