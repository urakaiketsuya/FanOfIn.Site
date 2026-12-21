import { CATALOG_CARD_ID_PATTERN, PERSONAL_TAG_COLORS, personalTagKey, type PersonalTag, type TagColor } from "@gatcg/shared";
import type { Env } from "./auth";
import { assertAllowedText } from "./content-policy";
import { ApiError, badRequest } from "./errors";

export async function listPersonalTags(env: Env, userId: string): Promise<PersonalTag[]> {
  const { results } = await env.ACCOUNT_DB.prepare(`SELECT t.id, t.name, t.color, t.created_at AS createdAt,
    t.updated_at AS updatedAt, t.last_used_at AS lastUsedAt, a.card_uuid AS card
    FROM personal_card_tags t LEFT JOIN personal_card_tag_assignments a
    ON t.user_id = a.user_id AND t.id = a.tag_id WHERE t.user_id = ?
    ORDER BY t.name_key, a.created_at DESC`).bind(userId).all<Omit<PersonalTag, "cards"> & {card: string | null}>();
  const tags = new Map<string, PersonalTag>();
  for (const { card, ...tag } of results) {
    if (!tags.has(tag.id)) tags.set(tag.id, { ...tag, cards: [] });
    if (card) tags.get(tag.id)!.cards.push(card);
  }
  return [...tags.values()];
}

function parseTag(body: Record<string, unknown>) {
  const name = typeof body.name === "string" ? body.name.normalize("NFKC").trim() : "";
  if (!name || [...name].length > 40 || /[\u0000-\u001f\u007f]/.test(name)) throw badRequest("Use 1–40 characters for the tag name.");
  assertAllowedText(name, "Tag name");
  if (!PERSONAL_TAG_COLORS.includes(body.color as TagColor)) throw badRequest("Choose a supported tag color.");
  return [name, personalTagKey(name), body.color as TagColor] as const;
}

export async function writePersonalTag(env: Env, userId: string, method: string, value: unknown, id?: string, card?: string) {
  const db = env.ACCOUNT_DB;
  const now = new Date().toISOString();
  const body = (value ?? {}) as Record<string, unknown>;
  const missing = () => new ApiError("Tag unavailable. Refresh your tags.", 404, "tag_missing");
  const assign = (tagId: string, uuid: unknown) => {
    if (typeof uuid !== "string" || !CATALOG_CARD_ID_PATTERN.test(uuid)) throw badRequest("Invalid card ID.");
    return db.prepare(`INSERT INTO personal_card_tag_assignments(user_id, tag_id, card_uuid, created_at)
      VALUES(?, ?, ?, ?) ON CONFLICT(user_id, tag_id, card_uuid) DO NOTHING`).bind(userId, tagId, uuid, now);
  };
  try {
    if (!id && method === "POST") {
      const tagId = crypto.randomUUID();
      const statements = [db.prepare(`INSERT INTO personal_card_tags(user_id, id, name, name_key, color, created_at, updated_at)
        VALUES(?, ?, ?, ?, ?, ?, ?)`).bind(userId, tagId, ...parseTag(body), now, now)];
      if (body.cardUuid !== undefined) statements.push(assign(tagId, body.cardUuid));
      await db.batch(statements);
      return { id: tagId };
    }
    if (!id) throw badRequest("Choose a tag.");
    if (card) {
      if (method === "PUT") await assign(id, card).run();
      else if (method === "DELETE") await db.prepare("DELETE FROM personal_card_tag_assignments WHERE user_id=? AND tag_id=? AND card_uuid=?").bind(userId, id, card).run();
      else throw badRequest("Invalid tag action.");
    } else if (method === "PATCH") {
      const result = await db.prepare("UPDATE personal_card_tags SET name=?, name_key=?, color=?, updated_at=? WHERE user_id=? AND id=?")
        .bind(...parseTag(body), now, userId, id).run();
      if (!result.meta.changes) throw missing();
    } else if (method === "DELETE") {
      await db.prepare("DELETE FROM personal_card_tags WHERE user_id=? AND id=?").bind(userId, id).run();
    } else throw badRequest("Invalid tag action.");
    return { id };
  } catch (error) {
    const message = String(error);
    if (message.includes("personal_assignment_limit")) throw badRequest("Each card can have up to 25 tags.");
    if (message.includes("personal_tag_limit")) throw badRequest("You can have up to 250 tags.");
    if (message.includes("UNIQUE constraint failed: personal_card_tags")) throw new ApiError("You already have a tag with that name.", 409, "duplicate_tag");
    if (message.includes("FOREIGN KEY constraint failed")) throw missing();
    throw error;
  }
}
