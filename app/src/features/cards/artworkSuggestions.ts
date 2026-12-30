import { resolveTag, tagRelationships, cardTagCategory, cardTagKey, type Card, type CardTagLookup } from "@gatcg/shared";
import type { Change } from "./artworkDraft";

export interface TagSuggestion { tag: string; source: string }

/** A printing counts at most once per candidate even if several active tags match. */
export function relatedTags(lookup: CardTagLookup, active: Set<string>) {
  const counts = new Map<string, number>();
  const keys = [...active];
  if (keys.length) {
    for (const tags of lookup.editions.values()) {
      if (!keys.some(tag => tags.has(tag))) continue;
      for (const tag of tags) {
        if (!active.has(tag) && cardTagCategory(tag) !== "Gameplay") counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}

export function artworkSuggestions(
  card: Pick<Card, "name" | "editions" | "subtypes">, editionId: string, lookup: CardTagLookup,
  available: readonly { name: string }[], changes: Change[], recent: string[],
): TagSuggestion[] {
  const names = new Map(available.filter(t => cardTagCategory(t.name) !== "Gameplay").map(t => [cardTagKey(t.name), t.name]));
  const active = new Set([...lookup.editions.get(editionId) ?? []].filter(t => names.has(cardTagKey(t))));
  const excluded = new Set([...active].map(cardTagKey));
  for (const change of changes) {
    const key = cardTagKey(change.tag);
    excluded.add(key);
    const name = names.get(key);
    if (!name) continue;
    if (change.action === "remove") active.delete(name);
    else active.add(name);
  }
  const picks: TagSuggestion[] = [];
  function offer(value: string, source: string) {
    const key = cardTagKey(resolveTag(value, lookup.aliases));
    const tag = names.get(key);
    if (!tag || excluded.has(key)) return;
    excluded.add(key);
    picks.push({ tag, source });
  }

  // Only whole names, explicit aliases and exact subtype labels are evidence.
  offer(card.name.split(",")[0], "Card name");
  for (const subtype of card.subtypes) offer(subtype, "Subtype");
  const siblings = new Map<string, number>();
  for (const edition of card.editions) {
    if (edition.uuid === editionId) continue;
    for (const tag of lookup.editions.get(edition.uuid) ?? []) siblings.set(tag, (siblings.get(tag) ?? 0) + 1);
  }
  for (const [tag] of [...siblings].sort(([a, x], [b, y]) => y - x || a.localeCompare(b))) offer(tag, "Other printing");
  const hidden = new Set<string>();
  const pinned = new Set<string>();
  for (const name of active) {
    for (const [tag, hide] of tagRelationships(name, lookup.directory, lookup.aliases)) {
      (hide ? hidden : pinned).add(tag);
    }
  }
  for (const tag of pinned) offer(tag, "Linked tag");
  for (const [tag, count] of relatedTags(lookup, active)) {
    if (count >= 2 && !hidden.has(tag)) offer(tag, "Linked tag");
  }
  for (const tag of recent) offer(tag, "Recently used");
  return picks.slice(0, 4);
}
