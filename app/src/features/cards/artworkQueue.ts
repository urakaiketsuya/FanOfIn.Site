import { cardTagKey, resolveTag, cardTagCategory, type Card, type CardTagLookup } from "@gatcg/shared";

export interface QueueProgress {
  current: string;
  skipped: Set<string>;
  submitted: Set<string>;
}

export function emptyQueueProgress(): QueueProgress {
  return { current: "", skipped: new Set(), submitted: new Set() };
}

export function untaggedArtwork(cards: Card[], lookup: CardTagLookup) {
  return cards.filter(card => !card.uuid.startsWith("preview:"))
    .sort((a, b) => a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid))
    .flatMap(card => card.editions.filter(edition => edition.image &&
      ![...lookup.editions.get(edition.uuid) ?? []].some(tag => cardTagCategory(tag) !== "Gameplay"))
      .map(edition => ({ card, edition })));
}

export function queuePosition(items: ReturnType<typeof untaggedArtwork>, progress: QueueProgress) {
  const remaining = items.filter(({ edition }) =>
    !progress.skipped.has(edition.uuid) && !progress.submitted.has(edition.uuid));
  const current = remaining.find(item => item.edition.uuid === progress.current) ?? remaining[0];
  const skipped = items.filter(({ edition }) => progress.skipped.has(edition.uuid));
  return { current, remaining: remaining.length, skipped: skipped.length };
}

export function advanceQueue(progress: QueueProgress, edition: string, action: "submitted" | "skipped"): QueueProgress {
  return { ...progress, current: "", [action]: new Set(progress[action]).add(edition) };
}

/** Flag a published subject only on already-tagged printings. This is a review hint. */
export function missingSubjects(cards: Card[], lookup: CardTagLookup, tags: readonly { name: string }[]) {
  const names = new Map(tags.filter(t => cardTagCategory(t.name) !== "Gameplay").map(t => [cardTagKey(t.name), t.name]));
  return cards.filter(c => !c.uuid.startsWith("preview:"))
    .sort((a, b) => a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid))
    .flatMap(card => {
      const subject = names.get(cardTagKey(resolveTag(card.name.split(",")[0], lookup.aliases)));
      if (!subject) return [];
      return card.editions.filter(edition => {
        const current = lookup.editions.get(edition.uuid);
        return edition.image && current && !current.has(subject) && [...current].some(t => cardTagCategory(t) !== "Gameplay");
      }).map(edition => ({ card, edition, subject }));
    });
}
