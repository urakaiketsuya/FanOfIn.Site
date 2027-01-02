import { WISHLIST_PRIORITIES, wishlistReductions, type TradeLine, type DeckWantImport, type DeckWantLine } from "@gatcg/shared";
import { assetJson } from "./assets";
import type { AuthUser, Env } from "./auth";
import { ApiError, badRequest } from "./errors";
import type { PrintingCatalog } from "./printing-catalog";

// Compare the same ordered snapshot in the final batch, including new and deleted
// wants. Owner-only priorities neither affect compatibility nor get overwritten.
const matchingWants = `SELECT json_group_array(json_object(
    'id',id,'cardUuid',card_uuid,'editionUuid',edition_uuid,'finish',finish,
    'condition',condition,'language',language,'quantity',quantity,
    'acceptsAlternatives',json(CASE WHEN accepts_alternatives THEN 'true' ELSE 'false' END)
  )) AS snapshot FROM (
    SELECT * FROM binder_items WHERE user_id=? AND kind='wanted'
      AND card_uuid IN (SELECT value FROM json_each(?)) ORDER BY id
  )`;

/** Guard and writes belong in the same batch as the trade completion claim. */
export async function planWishlistReceipt(db: D1Database, userId: string, received: TradeLine[], eventId: string, now: string) {
  const cards = JSON.stringify([...new Set(received.map(line => line.cardUuid))]);
  const row = await db.prepare(matchingWants).bind(userId, cards).first<{ snapshot: string }>();
  if (!row) throw new Error("Could not read trade wishlist");
  const changes = wishlistReductions(received, JSON.parse(row.snapshot));
  const guard = db.prepare(`DELETE FROM trade_events WHERE id=? AND (${matchingWants}) <> ?`)
    .bind(eventId, userId, cards, row.snapshot);
  const writes: D1PreparedStatement[] = [];
  const claimed = "EXISTS (SELECT 1 FROM trade_events WHERE id=?)";
  const fulfilled = changes.filter(change => !change.remaining).map(change => change.id);
  if (fulfilled.length) {
    // Event entries linked to a fulfilled want cascade with its listing.
    writes.push(db.prepare(`DELETE FROM binder_items WHERE user_id=? AND kind='wanted'
      AND id IN (SELECT value FROM json_each(?)) AND ${claimed}`).bind(userId, JSON.stringify(fulfilled), eventId));
  }
  const partial = changes.filter(change => change.remaining > 0);
  if (partial.length) {
    const remaining = `WITH remaining AS (SELECT json_extract(value,'$.id') listing,
      json_extract(value,'$.remaining') copies FROM json_each(?))`;
    const payload = JSON.stringify(partial);
    writes.push(db.prepare(`${remaining} UPDATE binder_items SET quantity=r.copies, updated_at=?
      FROM remaining r WHERE id=r.listing AND user_id=? AND kind='wanted' AND ${claimed}`)
      .bind(payload, now, userId, eventId));
    // Keep smaller selections intact. A saved cap must not exceed the remaining want.
    writes.push(db.prepare(`${remaining} UPDATE event_binder_entries SET quantity=r.copies
      FROM remaining r WHERE listing_id=r.listing AND user_id=? AND quantity>r.copies AND ${claimed}`)
      .bind(payload, userId, eventId));
  }
  return { guard, writes };
}

export async function setWishlistPriority(env: Env, user: AuthUser, id: string, raw: unknown) {
  const priority = (raw as { priority?: unknown } | null)?.priority;
  if (!WISHLIST_PRIORITIES.some(value => value === priority)) throw badRequest("Choose a wishlist priority");
  // Private changes must not affect public timestamps, match ranking or listing order.
  const result = await env.ACCOUNT_DB.prepare(
    "UPDATE binder_items SET wishlist_priority=? WHERE id=? AND user_id=? AND kind='wanted'",
  ).bind(priority, id, user.id).run();
  if (!result.meta.changes) throw new ApiError("Wanted listing not found", 404, "binder_item_not_found");
}

function parseImport(raw: unknown): DeckWantImport {
  const input = raw as Partial<DeckWantImport> | null;
  if (!input || typeof input.public !== "boolean" || typeof input.requestId !== "string" ||
      !/^[a-f0-9-]{36}$/.test(input.requestId) || !Array.isArray(input.lines) ||
      !input.lines.length || input.lines.length > 250) throw badRequest("Invalid deck review");
  const ids = new Set<string>();
  const lines = input.lines.map((line: DeckWantLine) => {
    if (!line || typeof line.cardUuid !== "string" || !line.cardUuid || ids.has(line.cardUuid) ||
        ![line.required, line.owned, line.wanted, line.quantity].every(Number.isSafeInteger) ||
        line.required > 999 || line.owned < 0 || line.wanted < 0 || line.quantity < 1 ||
        line.quantity > line.required - line.owned - line.wanted) throw badRequest("Invalid missing quantity");
    const { cardUuid, required, owned, wanted, quantity } = line;
    ids.add(cardUuid);
    return { cardUuid, required, owned, wanted, quantity };
  });
  return { requestId: input.requestId, public: input.public, lines };
}

export async function importDeckWants(env: Env, user: AuthUser, raw: unknown) {
  const input = parseImport(raw);
  const db = env.ACCOUNT_DB;
  const payload = JSON.stringify(input);
  const conflict = () => new ApiError("Collection or wishlist changed. Review the missing copies again.", 409, "wishlist_changed");
  const replay = async () => {
    const row = await db.prepare("SELECT payload FROM binder_merge_receipts WHERE user_id=? AND request_id=?")
      .bind(user.id, input.requestId).first<{ payload: string }>();
    if (row && row.payload !== payload) throw conflict();
    return !!row;
  };
  if (await replay()) return;

  const catalog = await assetJson<PrintingCatalog>(env, "/data/card-printings.json");
  const names = new Map(Object.values(catalog).map(([uuid, name]) => [uuid, name]));
  const rows = input.lines.map(line => {
    const name = names.get(line.cardUuid);
    if (!name) throw badRequest("Unknown card. Reload the catalog and review your deck.");
    return { ...line, name, id: crypto.randomUUID() };
  });

  // The review is one transaction. Check physical ownership, all existing wants and
  // general visibility in the write. Only an unrestricted want may receive extra copies.
  const write = db.prepare(`
    WITH proposed AS (
      SELECT json_extract(value,'$.id') id, json_extract(value,'$.cardUuid') card,
        json_extract(value,'$.name') name, json_extract(value,'$.quantity') qty,
        json_extract(value,'$.owned') owned, json_extract(value,'$.wanted') wanted
      FROM json_each(?)
    )
    INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at)
    SELECT COALESCE((SELECT id FROM binder_items WHERE user_id=? AND kind='wanted' AND card_uuid=p.card
      AND edition_uuid IS NULL AND finish='unspecified' AND condition='Any' AND language='Any'
      AND accepts_alternatives=1 ORDER BY id LIMIT 1), p.id), ?, 'wanted', p.card, p.name, p.qty, ?
    FROM proposed p
    WHERE COALESCE((SELECT is_public FROM binder_settings WHERE user_id=?),0)=?
      AND p.owned=(SELECT COALESCE(SUM(owned_quantity),0) FROM collection_entries WHERE user_id=? AND card_uuid=p.card)
        + (SELECT COALESCE(SUM(owned_quantity),0) FROM collection_printing_entries WHERE user_id=? AND card_uuid=p.card)
      AND p.wanted=(SELECT COALESCE(SUM(quantity),0) FROM binder_items WHERE user_id=? AND kind='wanted' AND card_uuid=p.card)
    ON CONFLICT(id) DO UPDATE SET quantity=binder_items.quantity+excluded.quantity, updated_at=excluded.updated_at
    WHERE binder_items.user_id=excluded.user_id AND binder_items.card_uuid=excluded.card_uuid AND binder_items.kind='wanted'
  `).bind(JSON.stringify(rows), user.id, user.id, new Date().toISOString(), user.id, Number(input.public), user.id, user.id, user.id);
  // The receipt's CHECK(applied=1) rolls back every row if even one snapshot was stale.
  const receipt = db.prepare("INSERT INTO binder_merge_receipts(user_id,request_id,payload,applied) VALUES(?,?,?,changes()=?)")
    .bind(user.id, input.requestId, payload, rows.length);
  try { await db.batch([write, receipt]); }
  catch (error) {
    if (await replay()) return;
    if (/constraint/i.test(String(error))) throw conflict();
    throw error;
  }
}
