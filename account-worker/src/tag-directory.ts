import { canonicalCardTag, cardTagCategory, cardTagKey, directoryAliases, directoryTags, resolveTag,
  type CardTagsData } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { assetJson } from "./assets";
import { canReviewTags, listTagOverrides, readDirectory } from "./card-tags";
import { assertAllowedText } from "./content-policy";
import { ApiError, badRequest } from "./errors";

export async function editDirectory(env: Env, user: AuthUser, body: unknown) {
  if (!await canReviewTags(env, user)) throw new ApiError("Reviewer access required", 403, "tag_review_forbidden");
  if (!body || typeof body !== "object") throw badRequest("Invalid edit");
  const { tag, value, action, revision } = body as Record<string, unknown>;
  if (typeof tag !== "string" || typeof value !== "string" || value.length > 100 || (!value.trim() && action !== "portrait")) throw badRequest("Invalid tag setting");
  const directory = await readDirectory(env);
  const conflict = () => new ApiError("Settings changed. Refresh and try again.", 409, "directory_changed");
  if (directory.revision !== revision) throw conflict();
  const [source, overrides, catalog] = await Promise.all([
    assetJson<CardTagsData>(env, "/data/community/card-tags.json"), listTagOverrides(env),
    assetJson<{ cards: { uuid: string; editions: { uuid: string }[] }[] }>(env, "/data/community/card-tag-targets.json"),
  ]);
  const aliases = directoryAliases(directory);
  const data = directoryTags(source, overrides, catalog.cards, aliases);
  const known = new Map(data.tags.filter(t => cardTagCategory(t.name) !== "Gameplay").map(t => [cardTagKey(t.name), t.name]));
  if (known.get(cardTagKey(tag)) !== tag) throw badRequest("Choose an existing art tag");
  const other = known.get(cardTagKey(value));
  if (action === "portrait") {
    if (value && (!catalog.cards.some(c => c.editions.some(e => e.uuid === value)) ||
      !data.editions[value]?.some(i => data.tags[i].name === tag))) throw badRequest("Choose a tagged printing");
    directory.portraits = directory.portraits.filter(p => p.tag !== tag);
    if (value) directory.portraits.push({ tag, edition: value });
  } else if (action === "detach") {
    if (aliases.get(cardTagKey(value)) !== tag) throw badRequest("Unknown alias");
    directory.aliases = directory.aliases.filter(a => cardTagKey(a.name) !== cardTagKey(value));
  } else if (action === "alias" || action === "merge") {
    const name = canonicalCardTag(value);
    assertAllowedText(name, "Alias");
    if (aliases.has(cardTagKey(name)) || cardTagCategory(name) === "Gameplay" ||
        (action === "alias" ? !!other || name.toLowerCase() !== value.trim().replace(/\s+/g, " ").toLowerCase() : !other || other === tag))
      throw badRequest("Choose a distinct art tag or unused alias");
    directory.aliases.push({ name: other ?? name, target: tag });
  } else if (action === "link" || action === "hide" || action === "reset") {
    if (!other || other === tag) throw badRequest("Choose another art tag");
    directory.links = directory.links.filter(row => {
      const a = resolveTag(row.tag, aliases), b = resolveTag(row.other, aliases);
      return !(a === tag && b === other || a === other && b === tag);
    });
    if (action !== "reset") directory.links.push({ tag, other, hidden: action === "hide" });
  } else throw badRequest("Unknown edit");
  directory.revision++;
  const saved = await env.ACCOUNT_DB.prepare(`INSERT OR IGNORE INTO art_tag_directory(revision, settings, reviewer_id)
    VALUES (?, ?, ?)`).bind(directory.revision, JSON.stringify(directory), user.id).run();
  if (!saved.meta.changes) throw conflict();
  return directory;
}
