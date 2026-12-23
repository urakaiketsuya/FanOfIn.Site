export const MAX_DECK_TAGS = 8;
export const MIN_DECK_TAG_LENGTH = 2;
export const MAX_DECK_TAG_LENGTH = 24;

/** The editor checks trimmed input. The worker also collapses whitespace before checking. */
export function validDeckTagLength(tag: string): boolean {
  return tag.length >= MIN_DECK_TAG_LENGTH && tag.length <= MAX_DECK_TAG_LENGTH;
}
