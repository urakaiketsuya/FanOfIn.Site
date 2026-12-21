import { tagRelationships, cardTagCategory, type Card, type CardTagLookup } from '@gatcg/shared';

export function artTagImages(cards: Card[], lookup?: CardTagLookup) {
  const images = new Map<string, string>();
  const scores = new Map<string, number>();
  if (!lookup) return images;
  const portraits = new Map(lookup.directory?.portraits.map(p => [p.tag, p.edition]));
  for (const card of cards) {
    for (const edition of card.editions) {
      const tags = lookup.editions.get(edition.uuid);
      if (!tags || !edition.image) continue;
      for (const tag of tags) {
        if (cardTagCategory(tag) === 'Gameplay') continue;
        // Prefer a namesake card, then a printing with fewer competing subjects.
        const name = card.name.toLowerCase(), subject = tag.toLowerCase();
        const score = portraits.get(tag) === edition.uuid ? Infinity : (name.startsWith(subject.split(' ')[0] + ',') || name.includes(subject) ? 2 : 0) + 1 / tags.size;
        if (score > (scores.get(tag) ?? 0)) {
          images.set(tag, edition.image);
          scores.set(tag, score);
        }
      }
    }
  }
  return images;
}

export function linkedArtTags(tag: string, matches: { edition: { uuid: string } }[], lookup?: CardTagLookup) {
  const counts = new Map<string, number>();
  for (const { edition } of matches) {
    const tags = lookup?.editions.get(edition.uuid);
    if (!tags?.has(tag)) continue;
    for (const other of tags) {
      if (other !== tag && cardTagCategory(other) !== 'Gameplay') counts.set(other, (counts.get(other) ?? 0) + 1);
    }
  }
  const edits = tagRelationships(tag, lookup?.directory, lookup?.aliases);
  for (const [other, hidden] of edits) {
    if (hidden) counts.delete(other);
    else if (!counts.has(other)) counts.set(other, 0);
  }
  return [...counts].sort(([a, x], [b, y]) => Number(edits.has(b)) - Number(edits.has(a)) || y - x || a.localeCompare(b));
}
