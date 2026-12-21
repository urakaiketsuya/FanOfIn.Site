import { CATALOG_CARD_ID_PATTERN, MAX_TAG_BATCH_PAIRS } from "@gatcg/shared";
import type { Env } from "./auth";
import { ApiError, badRequest } from "./errors";

const idPattern = /^[a-f0-9-]{36}$/;
function ids(value: unknown, pattern = idPattern) {
  if (!Array.isArray(value) || value.some(id => typeof id !== "string" || !pattern.test(id))) throw badRequest("Invalid selection.");
  return [...new Set<string>(value)].sort();
}

export async function batchPersonalTags(env: Env, user: string, input: unknown) {
  const db = env.ACCOUNT_DB;
  const body = (input ?? {}) as Record<string, unknown>;
  const id = body.requestId;
  if (typeof id !== "string" || !idPattern.test(id)) throw badRequest("Invalid request ID.");
  const conflict = () => new ApiError("Tags changed. Refresh your selection.", 409, "tag_conflict");
  if (body.undo === true) {
    // Claim the snapshot inside the transaction before assignment triggers clear it.
    const [claim] = await db.batch([
      db.prepare(`UPDATE personal_tag_batches SET undone=1, delta=(
        SELECT delta FROM personal_tag_undo WHERE user_id=? AND request_id=?)
        WHERE user_id=? AND request_id=? AND undone=0 AND EXISTS(
        SELECT 1 FROM personal_tag_undo WHERE user_id=? AND request_id=?)`).bind(user,id,user,id,user,id),
      db.prepare(`DELETE FROM personal_card_tag_assignments WHERE user_id=? AND (tag_id,card_uuid) IN (
        SELECT value->>0,value->>1 FROM personal_tag_batches, json_each(delta)
        WHERE user_id=? AND request_id=? AND value->>2 IS NULL)`).bind(user,user,id),
      db.prepare(`INSERT INTO personal_card_tag_assignments(user_id,tag_id,card_uuid,created_at)
        SELECT ?,value->>0,value->>1,value->>2 FROM personal_tag_batches, json_each(delta)
        WHERE user_id=? AND request_id=? AND value->>2 IS NOT NULL`).bind(user,user,id),
      db.prepare("UPDATE personal_tag_batches SET delta=NULL WHERE user_id=? AND request_id=?").bind(user,id),
      db.prepare("DELETE FROM personal_tag_undo WHERE user_id=? AND request_id=?").bind(user,id),
    ]);
    if (!claim.meta.changes && !await db.prepare("SELECT 1 FROM personal_tag_batches WHERE user_id=? AND request_id=? AND undone=1").bind(user,id).first()) throw conflict();
    return { id };
  }
  const cards = ids(body.cardUuids, CATALOG_CARD_ID_PATTERN);
  const add = ids(body.addTagIds), remove = ids(body.removeTagIds);
  const tags = [...add,...remove];
  if (!cards.length || !tags.length || tags.length > 250 || cards.length * tags.length > MAX_TAG_BATCH_PAIRS || add.some(t => remove.includes(t))) throw badRequest("Invalid batch size or conflicting changes.");
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([cards,add,remove])))), b => b.toString(16).padStart(2,"0")).join("");
  const now = Date.now();
  const selected = JSON.stringify(cards);
  try {
    const [, receipt] = await db.batch([
      db.prepare("DELETE FROM personal_tag_batches WHERE user_id=? AND created_at<?").bind(user,now-86400000),
      // Guard the entire operation on ownership, including removal-only commands.
      db.prepare(`INSERT INTO personal_tag_batches(user_id,request_id,digest,created_at,delta)
        SELECT ?,?,?,?,(SELECT json_group_array(json_array(t.value,c.value,a.created_at))
          FROM json_each(?) t CROSS JOIN json_each(?) c LEFT JOIN personal_card_tag_assignments a
          ON a.user_id=? AND a.tag_id=t.value AND a.card_uuid=c.value
          WHERE (t.key < ?) = (a.created_at IS NULL))
        WHERE (SELECT count(*) FROM personal_card_tags WHERE user_id=? AND id IN (SELECT value FROM json_each(?)))=?`)
        .bind(user,id,digest,now,JSON.stringify(tags),selected,user,add.length,user,JSON.stringify(tags),tags.length),
      db.prepare(`DELETE FROM personal_card_tag_assignments WHERE user_id=? AND tag_id IN (SELECT value FROM json_each(?))
        AND card_uuid IN (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM personal_tag_batches WHERE user_id=? AND request_id=? AND delta IS NOT NULL)`)
        .bind(user,JSON.stringify(remove),selected,user,id),
      db.prepare(`INSERT INTO personal_card_tag_assignments(user_id,tag_id,card_uuid,created_at)
        SELECT ?,t.value,c.value,? FROM json_each(?) t CROSS JOIN json_each(?) c
        WHERE EXISTS(SELECT 1 FROM personal_tag_batches WHERE user_id=? AND request_id=? AND delta IS NOT NULL)
        ON CONFLICT(user_id,tag_id,card_uuid) DO NOTHING`).bind(user,new Date(now).toISOString(),JSON.stringify(add),selected,user,id),
      db.prepare(`INSERT OR REPLACE INTO personal_tag_undo SELECT user_id,request_id,delta FROM personal_tag_batches
        WHERE user_id=? AND request_id=? AND delta IS NOT NULL`).bind(user,id),
      db.prepare("UPDATE personal_tag_batches SET delta=NULL WHERE user_id=? AND request_id=?").bind(user,id),
    ]);
    if (!receipt.meta.changes) throw conflict();
  } catch (error) {
    if (String(error).includes("personal_assignment_limit")) throw badRequest("Each card can have up to 25 tags.");
    if (!String(error).includes("UNIQUE constraint failed: personal_tag_batches")) throw error;
    if (!await db.prepare("SELECT 1 FROM personal_tag_batches WHERE user_id=? AND request_id=? AND digest=? AND undone=0").bind(user,id,digest).first()) throw conflict();
  }
  return { id };
}
