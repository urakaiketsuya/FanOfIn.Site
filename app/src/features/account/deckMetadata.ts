import { MAX_DECK_TAGS, MAX_DECK_TAG_LENGTH, MIN_DECK_TAG_LENGTH, validDeckTagLength, type SavedDeckDetail } from "@gatcg/shared";

export const tagLengthMessage = `Each tag must be ${MIN_DECK_TAG_LENGTH}–${MAX_DECK_TAG_LENGTH} characters.`;

export interface DeckDetailsDraft {
  title: string;
  description: string;
  tagsText: string;
}

export function deckMetadataInput({ title, description, tagsText }: DeckDetailsDraft) {
  const tags = tagsText.split(",").map(tag => tag.trim()).filter(Boolean);
  if (tags.length > MAX_DECK_TAGS) throw new Error(`Use no more than ${MAX_DECK_TAGS} tags.`);
  if (tags.some(tag => !validDeckTagLength(tag))) throw new Error(tagLengthMessage);
  return { title, description, tags };
}

// Refreshing sharing or details must never rebase an editor onto someone else's version.
export function sameDeckContent(current: SavedDeckDetail, fresh: SavedDeckDetail) {
  return current.id === fresh.id && current.currentVersionId === fresh.currentVersionId
    && current.format === fresh.format && current.championName === fresh.championName
    && JSON.stringify(current.decklist) === JSON.stringify(fresh.decklist)
    && JSON.stringify(current.maybeboard) === JSON.stringify(fresh.maybeboard);
}
