import { canonicalCardTag, cardTagKey } from "./cardTags.js";
import { mergeTagOverrides } from "./tagContributions.js";
import type { CardTagsData } from "./card-tag-types.js";
import type { TagOverride } from "./tag-contribution-types.js";

export interface TagDirectory {
  revision: number;
  aliases: { name: string; target: string }[];
  portraits: { tag: string; edition: string }[];
  links: { tag: string; other: string; hidden: boolean }[];
}
export interface DirectoryEdit {
  revision: number;
  tag: string;
  action: "alias" | "merge" | "detach" | "portrait" | "link" | "hide" | "reset";
  value: string;
}

export function directoryAliases(directory?: TagDirectory) {
  const map = new Map(directory?.aliases.map(row => [cardTagKey(row.name), row.target]));
  // A previous merge target may itself have been merged later.
  for (const [key, name] of map) {
    let target = name;
    for (let i = 0; i < map.size; i++) {
      const next = map.get(cardTagKey(target));
      if (!next) break;
      target = next;
    }
    map.set(key, target);
  }
  return map;
}

export function resolveTag(name: string, aliases?: ReadonlyMap<string, string>) {
  return aliases?.get(cardTagKey(name)) ?? canonicalCardTag(name);
}

export function directoryTags(source: CardTagsData, overrides: TagOverride[], cards: { uuid: string; editions: { uuid: string }[] }[], aliases: ReadonlyMap<string, string>) {
  // Resolve both sources before applying corrections so removals cover all merged names.
  const tags = source.tags.map(tag => ({ ...tag, name: resolveTag(tag.name, aliases) }));
  return mergeTagOverrides({ ...source, tags }, overrides.map(row => ({ ...row, tag: resolveTag(row.tag, aliases) })), cards);
}

export function tagRelationships(tag: string, directory?: TagDirectory, aliases?: ReadonlyMap<string, string>) {
  const result = new Map<string, boolean>();
  for (const row of directory?.links ?? []) {
    const a = resolveTag(row.tag, aliases), b = resolveTag(row.other, aliases);
    if (a !== b && (a === tag || b === tag)) result.set(a === tag ? b : a, row.hidden);
  }
  return result;
}
