import { cardTagCategory, cardTagKey, resolveTag, type CardTagLookup, type TagProposal, type TagTarget } from "@gatcg/shared";

export function groupReviewTargets(rows: TagProposal[]) {
  const groups = new Map<string, { target: TagTarget; changes: TagProposal[] }>();
  for (const row of rows) {
    for (const target of row.targets) {
      const key = JSON.stringify([target.cardUuid, target.editionUuid]);
      const group = groups.get(key);
      if (group) group.changes.push(row);
      else groups.set(key, { target, changes: [row] });
    }
  }
  return [...groups.values()];
}

export function reviewPreview(changes: TagProposal[], target: TagTarget, lookup: CardTagLookup) {
  const names = target.editionUuid ? lookup.editions.get(target.editionUuid) : lookup.cards.get(target.cardUuid);
  const current = [...names ?? []].filter(t => (cardTagCategory(t) === "Gameplay") === (target.editionUuid === null)).sort();
  const next = new Map(current.map(name => [cardTagKey(name), name]));
  for (const row of changes) {
    const name = resolveTag(row.tag, lookup.aliases);
    const key = cardTagKey(name);
    if (row.action === "remove") next.delete(key);
    else if (!next.has(key)) next.set(key, name);
  }
  const proposed = [...next.values()].sort();
  // Align retained tags in both columns, then show the additions and removals.
  current.sort((a, b) => Number(proposed.includes(b)) - Number(proposed.includes(a)));
  proposed.sort((a, b) => Number(current.includes(b)) - Number(current.includes(a)));
  const unchanged = proposed.length === current.length && proposed.every((name, i) => name === current[i]);
  return { current, proposed, unchanged };
}

export function opposingChanges(rows: TagProposal[], lookup?: CardTagLookup) {
  const seen = new Map<string, string>();
  for (const row of rows) {
    const key = cardTagKey(resolveTag(row.tag, lookup?.aliases));
    for (const target of row.targets) {
      const id = JSON.stringify([key, target.cardUuid, target.editionUuid]);
      if (seen.has(id) && seen.get(id) !== row.action) return true;
      seen.set(id, row.action);
    }
  }
  return false;
}
