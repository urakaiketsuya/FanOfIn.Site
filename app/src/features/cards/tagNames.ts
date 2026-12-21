import { cardTagKey } from "@gatcg/shared";

// Loose key: ignores case, spacing, punctuation and a trailing plural "s", so "Dragons" and "dragon" collide.
const looseKey = (name: string) => cardTagKey(name).replace(/[^\p{L}\p{N}]+/gu, "").replace(/s$/, "");

/** An existing tag that is almost the same as `value`, but not an exact match. */
export function nearDuplicateTag(value: string, tags: readonly { name: string }[]): string | undefined {
  const key = looseKey(value);
  if (!key || tags.some(tag => cardTagKey(tag.name) === cardTagKey(value))) return undefined;
  return tags.find(tag => looseKey(tag.name) === key)?.name;
}
