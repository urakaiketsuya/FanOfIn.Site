import { canonicalCardTag, cardTagCategory, cardTagKey, type TagProposalInput } from "@gatcg/shared";

export type Change = Pick<TagProposalInput, "tag" | "id" | "action">;
export type ArtworkDraft = { changes: Change[]; reason: string };

export function editTag(draft: ArtworkDraft, name: string, action: Change["action"]): ArtworkDraft {
  const tag = canonicalCardTag(name);
  if (!tag || cardTagCategory(tag) === "Gameplay") return draft;
  const remaining = draft.changes.filter(change => cardTagKey(change.tag) !== cardTagKey(tag));
  if (remaining.length !== draft.changes.length) return { ...draft, changes: remaining };
  if (remaining.length >= 50) return draft;
  return { ...draft, changes: [...remaining, { tag, action, id: crypto.randomUUID() }] };
}

export function artworkChanges(draft: ArtworkDraft, cardUuid: string, editionUuid: string): TagProposalInput[] {
  return draft.changes.map(change => ({ ...change, reason: draft.reason.trim(), targets: [{ cardUuid, editionUuid }] }));
}
