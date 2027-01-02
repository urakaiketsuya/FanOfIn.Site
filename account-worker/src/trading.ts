import { chicagoOutcome } from "./chicagoFunnel";
import { assertAllowedText, normalizeDisplayText } from "./content-policy";
import { eventPartner } from "./eventDirectory";
import type { BinderMerge, EventContext, WishlistPriority } from "@gatcg/shared";
import { resolveProfileAddress } from "./profile-address";
import type { AuthUser, Env } from "./auth";
import type { BinderItem, BinderItemKind, BinderSettings, PublicBinder, Trade, TradeLine, TradeMethod, TradeStatus } from "@gatcg/shared";
import { planWishlistReceipt } from "./wishlist";
import { effectiveBinderItems, binderItemsMatch, tradeAvailability, isCardFinish, type CardFinish } from "@gatcg/shared";
import { listCollectionTracking } from "./collectionTracking";
import { ApiError, badRequest } from "./errors";

const ACTIVE_RESERVATIONS: TradeStatus[] = ["accepted", "sender_sent", "recipient_sent", "both_sent"];

function settings(row?: Record<string, unknown> | null): BinderSettings {
  return { public: Boolean(row?.is_public), tradeMethod: (row?.trade_method as TradeMethod) ?? "either", location: String(row?.location ?? ""), notes: String(row?.notes ?? ""), updatedAt: row?.updated_at ? String(row.updated_at) : null };
}

async function reservations(env: Env): Promise<Map<string, number>> {
  const rows = await env.ACCOUNT_DB.prepare(`SELECT r.lines_json FROM trades t JOIN trade_revisions r ON r.trade_id = t.id AND r.revision_number = t.current_revision
    WHERE t.status IN ('accepted', 'sender_sent', 'recipient_sent', 'both_sent', 'disputed')`).all<{ lines_json: string }>();
  const result = new Map<string, number>();
  for (const row of rows.results) for (const line of JSON.parse(row.lines_json) as TradeLine[]) result.set(line.binderItemId, (result.get(line.binderItemId) ?? 0) + line.quantity);
  return result;
}

export function mapItem(row: Record<string, unknown>, reserved: number): BinderItem {
  return { id: String(row.id), kind: row.kind as BinderItemKind, cardUuid: String(row.card_uuid), cardName: String(row.card_name), editionUuid: row.edition_uuid ? String(row.edition_uuid) : null, finish: (row.finish ?? "unspecified") as CardFinish, setPrefix: row.set_prefix ? String(row.set_prefix) : null, collectorNumber: row.collector_number ? String(row.collector_number) : null, quantity: Number(row.quantity), reservedQuantity: reserved, condition: String(row.condition), language: String(row.language), acceptsAlternatives: Boolean(row.accepts_alternatives), updatedAt: String(row.updated_at) };
}

async function inventory(env: Env, userId: string) {
  const rows = await env.ACCOUNT_DB.prepare(`SELECT card_uuid,card_name,owned_quantity,proxy_quantity,finish,NULL edition_uuid FROM collection_entries WHERE user_id=? UNION ALL SELECT card_uuid,card_name,owned_quantity,proxy_quantity,finish,edition_uuid FROM collection_printing_entries WHERE user_id=?`).bind(userId,userId).all<{card_uuid:string;card_name:string;owned_quantity:number;proxy_quantity:number;edition_uuid:string|null;finish:CardFinish}>();
  return rows.results.map(row=>({cardUuid:row.card_uuid,cardName:row.card_name,ownedQuantity:row.owned_quantity,proxyQuantity:row.proxy_quantity,editionUuid:row.edition_uuid ?? undefined,finish:row.finish,updatedAt:""}));
}

async function listingRows(env: Env, userId: string) {
  const rows = await env.ACCOUNT_DB.prepare(`
    SELECT b.*, COALESCE(r.reserved, 0) reserved
    FROM binder_items b LEFT JOIN (
      SELECT binder_item_id, SUM(quantity) reserved FROM trade_card_reservations
      WHERE user_id=? GROUP BY binder_item_id
    ) r ON r.binder_item_id=b.id
    WHERE b.user_id=? ORDER BY b.kind, b.card_name COLLATE NOCASE`)
    .bind(userId, userId).all<Record<string, unknown>>();
  return rows.results;
}

async function itemsForUser(env: Env, userId: string, effective = false): Promise<BinderItem[]> {
  const rows = await listingRows(env, userId);
  const items = rows.map(row => mapItem(row, Number(row.reserved)));
  if (!effective) return items;
  return effectiveBinderItems(await inventory(env,userId),await listCollectionTracking(env,{id:userId} as AuthUser),items);
}

export function effectiveItemsForUser(env: Env, user: AuthUser): Promise<BinderItem[]> {
  return itemsForUser(env, user.id, true);
}

export async function myBinder(env: Env, user: AuthUser) {
  const row = await env.ACCOUNT_DB.prepare("SELECT * FROM binder_settings WHERE user_id = ?").bind(user.id).first<Record<string, unknown>>();
  const rows = await listingRows(env, user.id);
  const priorities: Record<string, WishlistPriority> = {};
  for (const item of rows) if (item.kind === "wanted") priorities[String(item.id)] = item.wishlist_priority as WishlistPriority;
  return { settings: settings(row), items: rows.map(item => mapItem(item, Number(item.reserved))), priorities };
}

export async function publicBinder(env: Env, profileSlug: string): Promise<PublicBinder | null> {
  const owner = await env.ACCOUNT_DB.prepare(`SELECT u.id, u.display_name, u.profile_slug, s.* FROM users u JOIN binder_settings s ON s.user_id = u.id
    WHERE u.profile_slug = ? AND u.profile_discoverable = 1 AND s.is_public = 1`).bind(await resolveProfileAddress(env, profileSlug)).first<Record<string, unknown>>();
  if (!owner) return null;
  return { owner: { displayName: String(owner.display_name), profileSlug: String(owner.profile_slug) }, settings: settings(owner), items: await itemsForUser(env, String(owner.id), true) };
}

export async function saveBinderSettings(env: Env, user: AuthUser, value: unknown): Promise<BinderSettings> {
  const input = value as Partial<BinderSettings> | null;
  if (!input || typeof input.public !== "boolean" || !["local", "shipping", "either"].includes(String(input.tradeMethod))) throw badRequest("Invalid binder settings");
  const location = typeof input.location === "string" ? input.location.trim().slice(0, 100) : "";
  const notes = typeof input.notes === "string" ? input.notes.trim().slice(0, 500) : "";
  const now = new Date().toISOString();
  await env.ACCOUNT_DB.prepare(`INSERT INTO binder_settings (user_id, is_public, trade_method, location, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET is_public = excluded.is_public, trade_method = excluded.trade_method, location = excluded.location, notes = excluded.notes, updated_at = excluded.updated_at`)
    .bind(user.id, input.public ? 1 : 0, input.tradeMethod, location, notes, now).run();
  return { public: input.public, tradeMethod: input.tradeMethod!, location, notes, updatedAt: now };
}

function parseItem(value: unknown): Omit<BinderItem, "id" | "reservedQuantity" | "updatedAt"> {
  const input = value as Partial<BinderItem> | null;
  const kind = input?.kind;
  const cardUuid = typeof input?.cardUuid === "string" ? input.cardUuid.trim() : "";
  const cardName = typeof input?.cardName === "string" ? input.cardName.trim().replace(/\s+/g, " ") : "";
  if (!input || !["available", "wanted"].includes(String(kind)) || !cardUuid || !cardName || !Number.isInteger(input.quantity) || input.quantity! < 1 || input.quantity! > 999) throw badRequest("Invalid binder item");
  if (input.finish !== undefined && !isCardFinish(input.finish)) throw badRequest("Invalid card finish");
  return { finish: input.finish ?? "unspecified", kind: kind!, cardUuid, cardName, editionUuid: typeof input.editionUuid === "string" && input.editionUuid ? input.editionUuid : null, setPrefix: typeof input.setPrefix === "string" ? input.setPrefix.slice(0, 40) : null, collectorNumber: typeof input.collectorNumber === "string" ? input.collectorNumber.slice(0, 80) : null, quantity: input.quantity!, condition: typeof input.condition === "string" ? input.condition.trim().slice(0, 40) || "Any" : "Any", language: typeof input.language === "string" ? input.language.trim().slice(0, 40) || "Any" : "Any", acceptsAlternatives: input.acceptsAlternatives !== false };
}

async function assertOwned(env: Env, userId: string, item: ReturnType<typeof parseItem>, excludeId?: string): Promise<void> {
  if (item.kind !== "available") return;
  const owned = item.editionUuid
    ? await env.ACCOUNT_DB.prepare("SELECT owned_quantity FROM collection_printing_entries WHERE user_id = ? AND edition_uuid = ? AND finish = ?").bind(userId, item.editionUuid, item.finish).first<{ owned_quantity: number }>()
    : await env.ACCOUNT_DB.prepare("SELECT owned_quantity FROM collection_entries WHERE user_id = ? AND card_uuid = ? AND finish = ?").bind(userId, item.cardUuid, item.finish).first<{ owned_quantity: number }>();
  const published = item.editionUuid
    ? await env.ACCOUNT_DB.prepare("SELECT COALESCE(SUM(quantity), 0) total FROM binder_items WHERE user_id=? AND kind='available' AND edition_uuid=? AND finish=? AND id != ?").bind(userId, item.editionUuid, item.finish, excludeId ?? "").first<{ total: number }>()
    : await env.ACCOUNT_DB.prepare("SELECT COALESCE(SUM(quantity), 0) total FROM binder_items WHERE user_id=? AND kind='available' AND card_uuid=? AND edition_uuid IS NULL AND finish=? AND id != ?").bind(userId, item.cardUuid, item.finish, excludeId ?? "").first<{ total: number }>();
  if ((owned?.owned_quantity ?? 0) < item.quantity + Number(published?.total ?? 0)) throw badRequest("Published availability cannot exceed your collection quantity");
  const available = tradeAvailability(item.cardUuid, await inventory(env,userId), (await listCollectionTracking(env,{id:userId} as AuthUser)).find(row=>row.cardUuid===item.cardUuid), (await itemsForUser(env,userId)).filter(row=>row.id!==excludeId));
  if (item.quantity > available.listable) throw badRequest("Release deck assignments or return loans before listing these copies; existing listings also use this availability.");
  if (excludeId) {
    const reserved = (await reservations(env)).get(excludeId) ?? 0;
    if (reserved > item.quantity) throw badRequest("Quantity cannot be lower than copies reserved by accepted trades");
  }
}

export async function createBinderItem(env: Env, user: AuthUser, value: unknown): Promise<{ id: string }> {
  const item = parseItem(value); await assertOwned(env, user.id, item);
  const id = crypto.randomUUID(), now = new Date().toISOString();
  await env.ACCOUNT_DB.prepare(`INSERT INTO binder_items (id, user_id, kind, card_uuid, card_name, edition_uuid, set_prefix, collector_number, quantity, condition, language, accepts_alternatives, updated_at, finish)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, user.id, item.kind, item.cardUuid, item.cardName, item.editionUuid, item.setPrefix, item.collectorNumber, item.quantity, item.condition, item.language, item.acceptsAlternatives ? 1 : 0, now, item.finish).run();
  return { id };
}

export async function updateBinderItem(env: Env, user: AuthUser, id: string, value: unknown): Promise<void> {
  const item = parseItem(value); await assertOwned(env, user.id, item, id);
  const db = env.ACCOUNT_DB;
  const identity = [item.kind, item.cardUuid, item.cardName, item.editionUuid, item.setPrefix,
    item.collectorNumber, item.finish, item.condition, item.language, Number(item.acceptsAlternatives)];
  // A public selection follows the listing ID. Check consent in the write itself,
  // including while the event feature is temporarily disabled. IS compares nullable printing fields.
  const result = await db.prepare(`UPDATE binder_items SET
      (kind, card_uuid, card_name, edition_uuid, set_prefix, collector_number, finish, condition, language, accepts_alternatives)
        = (?, ?, ?, ?, ?, ?, ?, ?, ?, ?), quantity = ?, updated_at = ?,
      wishlist_priority = CASE WHEN kind=? AND card_uuid=? THEN wishlist_priority ELSE 'normal' END
    WHERE id = ? AND user_id = ? AND (
      (kind, card_uuid, card_name, edition_uuid, set_prefix, collector_number, finish, condition, language, accepts_alternatives)
        IS (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      OR NOT EXISTS (
        SELECT 1 FROM event_binder_entries x
        JOIN event_binders b ON b.id=x.binder_id
        JOIN trade_event_catalog e ON e.id=b.event_id
        WHERE x.user_id=binder_items.user_id AND x.listing_id=binder_items.id
          AND b.visibility='public' AND e.publication_state='published'
      )
    )`).bind(...identity, item.quantity, new Date().toISOString(), item.kind, item.cardUuid, id, user.id, ...identity).run();
  if (result.meta.changes) return;
  if (!await db.prepare("SELECT 1 FROM binder_items WHERE id=? AND user_id=?").bind(id, user.id).first()) {
    throw new ApiError("Binder item not found", 404, "binder_item_not_found");
  }
  throw new ApiError("Remove this card from published event binders or unpublish them before changing its details. You can still edit quantity.",
    409, "published_event_listing");
}

export async function deleteBinderItem(env: Env, user: AuthUser, id: string): Promise<void> {
  if (((await reservations(env)).get(id) ?? 0) > 0) throw badRequest("An accepted trade reserves this item");
  const result = await env.ACCOUNT_DB.prepare("DELETE FROM binder_items WHERE id = ? AND user_id = ?").bind(id, user.id).run();
  // D1 includes event entry cascades in the affected row count.
  if (!result.meta.changes) throw new ApiError("Binder item not found", 404, "binder_item_not_found");
}

export async function binderMatches(env: Env, user: AuthUser): Promise<PublicBinder[]> {
  const mine = await itemsForUser(env, user.id, true);
  const wanted = new Set(mine.filter((item) => item.kind === "wanted").map((item) => item.cardUuid));
  const available = new Set(mine.filter((item) => item.kind === "available" && item.quantity > item.reservedQuantity).map((item) => item.cardUuid));
  if (!wanted.size && !available.size) return [];
  const profiles = await env.ACCOUNT_DB.prepare(`SELECT u.profile_slug FROM users u JOIN binder_settings s ON s.user_id = u.id WHERE u.id != ? AND u.profile_discoverable = 1 AND s.is_public = 1`).bind(user.id).all<{ profile_slug: string }>();
  const result: PublicBinder[] = [];
  for (const profile of profiles.results) {
    const binder = await publicBinder(env, profile.profile_slug);
    if (binder && binder.items.some(item => mine.some(own => binderItemsMatch(item, own) || binderItemsMatch(own, item)))) result.push(binder);
  }
  return result.slice(0, 50);
}

function parseLines(value: unknown): Array<Pick<TradeLine, "binderItemId" | "quantity">> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) throw badRequest("An offer needs 1–100 card lines");
  const seen = new Set<string>();
  return value.map((raw) => { const line = raw as { binderItemId?: unknown; quantity?: unknown }; if (typeof line.binderItemId !== "string" || seen.has(line.binderItemId) || !Number.isInteger(line.quantity) || Number(line.quantity) < 1 || Number(line.quantity) > 999) throw badRequest("Invalid or duplicate offer line"); seen.add(line.binderItemId); return { binderItemId: line.binderItemId, quantity: Number(line.quantity) }; });
}

async function snapshotLines(env: Env, senderId: string, recipientId: string, raw: unknown): Promise<TradeLine[]> {
  const requested = parseLines(raw), reserved = await reservations(env), lines: TradeLine[] = [];
  const cached = new Map<string,BinderItem[]>();
  for (const request of requested) {
    const row = await env.ACCOUNT_DB.prepare("SELECT * FROM binder_items WHERE id = ? AND kind = 'available' AND user_id IN (?, ?)").bind(request.binderItemId, senderId, recipientId).first<Record<string, unknown>>();
    if (!row) throw badRequest("Offer cards must come from either public binder");
    const ownerId=String(row.user_id);
    if(!cached.has(ownerId)) cached.set(ownerId,await itemsForUser(env,ownerId,true));
    const effective = cached.get(ownerId)!.find(item=>item.id===row.id);
    const free = (effective?.quantity ?? 0) - (reserved.get(String(row.id)) ?? 0);
    if (request.quantity > free) throw badRequest(`${String(row.card_name)} no longer has enough available copies`);
    lines.push({ direction: String(row.user_id) === senderId ? "sender_gives" : "recipient_gives", binderItemId: String(row.id), cardUuid: String(row.card_uuid), cardName: String(row.card_name), editionUuid: row.edition_uuid ? String(row.edition_uuid) : null, finish: (row.finish ?? "unspecified") as CardFinish, setPrefix: row.set_prefix ? String(row.set_prefix) : null, collectorNumber: row.collector_number ? String(row.collector_number) : null,
      condition: String(row.condition), language: String(row.language), quantity: request.quantity });
  }
  return lines;
}

async function tradeFor(env: Env, user: AuthUser, id: string): Promise<Record<string, unknown>> {
  const row = await env.ACCOUNT_DB.prepare("SELECT * FROM trades WHERE id = ? AND (sender_user_id = ? OR recipient_user_id = ?)").bind(id, user.id, user.id).first<Record<string, unknown>>();
  if (!row) throw new ApiError("Trade not found", 404, "trade_not_found");
  return row;
}

function tradeMessage(value: unknown) {
  const message = typeof value === "string" ? value.trim() : "";
  if (message.length > 1000) throw badRequest("Trade messages can have up to 1,000 characters");
  assertAllowedText(message, "Trade message");
  return message;
}

async function revisionLines(env: Env, trade: Record<string, unknown>, raw: unknown) {
  const sender = String(trade.sender_user_id), recipient = String(trade.recipient_user_id);
  if (!trade.event_context) return snapshotLines(env, sender, recipient, raw);
  return (await eventPartner(env, sender, JSON.parse(String(trade.event_context)), parseLines(raw), recipient)).lines;
}

export async function createTrade(env: Env, user: AuthUser, value: unknown): Promise<{ id: string }> {
  const input = value as { event?: EventContext; recipientProfileSlug?: unknown; lines?: unknown; message?: unknown } | null;
  if (!input || (!input.event && typeof input.recipientProfileSlug !== "string")) throw badRequest("A trade partner is required");
  const event = input.event ? { slug: input.event.slug, senderBinder: input.event.senderBinder, recipientBinder: input.event.recipientBinder } : null;
  const match = event ? await eventPartner(env, user.id, event, parseLines(input.lines)) : null;
  if (event && match) event.slug = match.slug;
  const recipient = match ??
    await env.ACCOUNT_DB.prepare(`SELECT u.id FROM users u JOIN binder_settings s ON s.user_id = u.id WHERE u.profile_slug = ? AND s.is_public = 1`).bind(await resolveProfileAddress(env, String(input.recipientProfileSlug))).first<{ id: string }>();
  if (!recipient || recipient.id === user.id) throw badRequest("Trade partner is unavailable");
  const lines = match?.lines ?? await snapshotLines(env, user.id, recipient.id, input.lines);
  const now = new Date().toISOString(), id = crypto.randomUUID(), message = tradeMessage(input.message);
  await env.ACCOUNT_DB.batch([
    env.ACCOUNT_DB.prepare("INSERT INTO trades (id, sender_user_id, recipient_user_id, status, created_at, updated_at,event_context) VALUES (?, ?, ?, 'sent', ?, ?, ?)").bind(id, user.id, recipient.id, now, now, event ? JSON.stringify(event) : null),
    env.ACCOUNT_DB.prepare("INSERT INTO trade_revisions (trade_id, revision_number, proposer_user_id, message, lines_json, created_at) VALUES (?, 1, ?, ?, ?, ?)").bind(id, user.id, message, JSON.stringify(lines), now),
    env.ACCOUNT_DB.prepare("INSERT INTO trade_events (id, trade_id, actor_user_id, event_type, created_at) VALUES (?, ?, ?, 'sent', ?)").bind(crypto.randomUUID(), id, user.id, now),
  ]);
  if (event?.slug === "ascent-chicago-2027") await chicagoOutcome(env, value, "proposal");
  return { id };
}

// Re-check consent on reads and in the write itself, including both block directions.
// Account exports and clearing one's own note do not require the partner to stay public.
const canShare = `EXISTS (
  SELECT 1 FROM trade_event_catalog e
  JOIN event_binders s ON s.event_id=e.id AND s.user_id=t.sender_user_id
  JOIN event_binders r ON r.event_id=e.id AND r.user_id=t.recipient_user_id
  JOIN users a ON a.id=s.user_id AND a.profile_discoverable=1
  JOIN users b ON b.id=r.user_id AND b.profile_discoverable=1
  WHERE e.slug=json_extract(t.event_context,'$.slug') AND e.publication_state='published'
    AND s.id=json_extract(t.event_context,'$.senderBinder') AND s.visibility='public'
    AND r.id=json_extract(t.event_context,'$.recipientBinder') AND r.visibility='public'
    AND EXISTS (SELECT 1 FROM event_binder_entries WHERE binder_id=s.id)
    AND EXISTS (SELECT 1 FROM event_binder_entries WHERE binder_id=r.id)
    AND NOT EXISTS (SELECT 1 FROM user_blocks x WHERE
      (x.blocker_user_id=s.user_id AND x.blocked_user_id=r.user_id) OR
      (x.blocker_user_id=r.user_id AND x.blocked_user_id=s.user_id))
)`;

export async function saveMeetingNote(env: Env, user: AuthUser, id: string, value: unknown) {
  const trade = await tradeFor(env, user, id);
  if (!trade.event_context || env.EVENT_BINDERS_ENABLED !== "true") throw new ApiError("Event trade unavailable", 404, "trade_not_found");
  const input = value as { note?: unknown; previous?: unknown } | null;
  if (typeof input?.note !== "string" || typeof input.previous !== "string") throw badRequest("Meeting note and previous value required");
  const note = normalizeDisplayText(input.note, "Meeting note", 240);
  const role = trade.sender_user_id === user.id ? "sender" : "recipient";
  const column = role + "_meeting_note";
  // One slot per original participant. Replaying a lost response is safe.
  const result = await env.ACCOUNT_DB.prepare(`UPDATE trades AS t SET ${column}=NULLIF(?1,'')
    WHERE id=?2 AND ${role}_user_id=?3 AND event_context IS NOT NULL
      AND COALESCE(${column},'') IN (?1,?4)
      AND (?1='' OR (status IN ('sent','countered','accepted') AND ${canShare}))`)
    .bind(note, id, user.id, input.previous).run();
  if (!result.meta.changes) throw new ApiError("Meeting note or trade changed. Refresh before editing.", 409, "trade_conflict");
}

// The event log also holds the durable per-participant confirmation receipts.
// A receipt belongs to one accepted revision and never counts as a shipping receipt.
function confirmedBy(role: "sender" | "recipient") {
  return `EXISTS (SELECT 1 FROM trade_events c WHERE c.trade_id=t.id
    AND c.event_type='in_person_confirmed' AND c.actor_user_id=t.${role}_user_id
    AND json_extract(c.details_json,'$.revision')=t.current_revision)`;
}

const confirmations = `${confirmedBy("sender")} sender_confirmed, ${confirmedBy("recipient")} recipient_confirmed`;
const noHandoff = "NOT EXISTS (SELECT 1 FROM trade_events c WHERE c.trade_id=t.id AND c.event_type='in_person_confirmed')";

export async function listTrades(env: Env, user: AuthUser, options: { event?: string | null; exporting?: boolean } = {}): Promise<Trade[]> {
  const slug = options.event;
  if (slug != null && !/^[a-zA-Z0-9_-]+$/.test(slug)) throw badRequest("Invalid event filter");
  const share = !options.exporting && env.EVENT_BINDERS_ENABLED === "true";
  const rows = await env.ACCOUNT_DB.prepare(`SELECT t.*, su.display_name sender_name, su.profile_slug sender_slug, ru.display_name recipient_name, ru.profile_slug recipient_slug,
    ${share ? canShare : "0"} can_share, ${confirmations},
    r.proposer_user_id, r.message, r.lines_json, r.created_at revision_created, pu.profile_slug proposer_slug
    FROM trades t JOIN users su ON su.id=t.sender_user_id JOIN users ru ON ru.id=t.recipient_user_id
    JOIN trade_revisions r ON r.trade_id=t.id AND r.revision_number=t.current_revision JOIN users pu ON pu.id=r.proposer_user_id
    WHERE (t.sender_user_id=? OR t.recipient_user_id=?)
      AND (? IS NULL OR json_extract(t.event_context,'$.slug')=?)
    ORDER BY t.updated_at DESC`).bind(user.id, user.id, slug ?? null, slug ?? null).all<Record<string, unknown>>();
  return rows.results.map(row => {
    const sender = row.sender_user_id === user.id;
    const mine = String((sender ? row.sender_meeting_note : row.recipient_meeting_note) ?? "");
    const partner = String((sender ? row.recipient_meeting_note : row.sender_meeting_note) ?? "");
    const status = row.status as TradeStatus;
    return {
      id: String(row.id), event: row.event_context ? JSON.parse(String(row.event_context)) : undefined, status,
      inPerson: status === "accepted" || row.sender_confirmed || row.recipient_confirmed ? {
        mine: !!(sender ? row.sender_confirmed : row.recipient_confirmed),
        partner: !!(sender ? row.recipient_confirmed : row.sender_confirmed),
      } : undefined,
      meetingNotes: row.event_context && (options.exporting || share && (row.can_share || mine)) ? {
        mine, partner: row.can_share ? partner : undefined,
        editable: !!row.can_share && ["sent", "countered", "accepted"].includes(status),
      } : undefined,
      sender: { displayName: String(row.sender_name), profileSlug: String(row.sender_slug) },
      recipient: { displayName: String(row.recipient_name), profileSlug: String(row.recipient_slug) },
      currentRevision: { number: Number(row.current_revision), proposerProfileSlug: String(row.proposer_slug),
        message: String(row.message), lines: JSON.parse(String(row.lines_json)) as TradeLine[], createdAt: String(row.revision_created) },
      createdAt: String(row.created_at), updatedAt: String(row.updated_at),
    };
  });
}

export async function counterTrade(env: Env, user: AuthUser, id: string, value: unknown): Promise<void> {
  const trade = await tradeFor(env, user, id);
  if (!["sent", "countered"].includes(String(trade.status))) throw badRequest("This offer can no longer be revised");
  const current = await env.ACCOUNT_DB.prepare("SELECT proposer_user_id FROM trade_revisions WHERE trade_id=? AND revision_number=?").bind(id, trade.current_revision).first<{ proposer_user_id: string }>();
  if (current?.proposer_user_id === user.id) throw badRequest("The other trader must respond to your offer");
  const input = value as { lines?: unknown; message?: unknown } | null;
  const lines = await revisionLines(env, trade, input?.lines);
  const revision = Number(trade.current_revision) + 1, now = new Date().toISOString();
  const changed = await env.ACCOUNT_DB.batch([
    env.ACCOUNT_DB.prepare("INSERT INTO trade_revisions (trade_id, revision_number, proposer_user_id, message, lines_json, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM trades WHERE id=? AND status=? AND current_revision=?)").bind(id, revision, user.id, tradeMessage(input?.message), JSON.stringify(lines), now, id, trade.status, trade.current_revision),
    env.ACCOUNT_DB.prepare("UPDATE trades SET status='countered', current_revision=?, updated_at=? WHERE id=? AND status=? AND current_revision=? AND changes()=1").bind(revision, now, id, trade.status, trade.current_revision),
    env.ACCOUNT_DB.prepare("INSERT INTO trade_events (id, trade_id, actor_user_id, event_type, created_at) SELECT ?, ?, ?, 'countered', ? WHERE changes()=1").bind(crypto.randomUUID(), id, user.id, now),
  ]);
  if (!changed[1].meta.changes) throw new ApiError("Trade changed; reload before retrying", 409, "trade_conflict");
}

export async function confirmInPerson(env: Env, user: AuthUser, id: string, value: unknown): Promise<boolean> {
  const revision = (value as { revision?: unknown } | null)?.revision;
  if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) throw badRequest("Trade revision required");
  const db = env.ACCOUNT_DB;
  const now = new Date().toISOString();
  // Only the first participant can insert here. Concurrent calls see that receipt
  // in their own transaction before deciding whether they can finish the trade.
  const [first, , current] = await db.batch<Record<string, unknown>>([
    db.prepare(`INSERT INTO trade_events (id,trade_id,actor_user_id,event_type,details_json,created_at)
      SELECT ?,t.id,?,'in_person_confirmed',json_object('revision',t.current_revision),? FROM trades t
      WHERE t.id=? AND t.status='accepted' AND t.current_revision=?
        AND (t.sender_user_id=? OR t.recipient_user_id=?) AND ${noHandoff}`)
      .bind(crypto.randomUUID(), user.id, now, id, revision, user.id, user.id),
    db.prepare("UPDATE trades SET updated_at=? WHERE id=? AND changes()=1").bind(now, id),
    db.prepare(`SELECT t.*, ${confirmations} FROM trades t WHERE t.id=? AND (t.sender_user_id=? OR t.recipient_user_id=?)`)
      .bind(id, user.id, user.id),
  ]);
  if (first.meta.changes) return false;
  const trade = current.results[0];
  if (!trade) throw new ApiError("Trade not found", 404, "trade_not_found");
  const sender = trade.sender_user_id === user.id;
  const mine = sender ? trade.sender_confirmed : trade.recipient_confirmed;
  const other = sender ? trade.recipient_confirmed : trade.sender_confirmed;
  if (trade.current_revision !== revision || (trade.status !== "accepted" && !(trade.status === "completed" && mine && other))) {
    throw new ApiError("This trade is no longer awaiting an in-person exchange. Refresh your trades.", 409, "trade_conflict");
  }
  if (mine) return trade.status === "completed";
  if (!other) throw new ApiError("Trade changed. Refresh your trades.", 409, "trade_conflict");
  await applyCompletedTrade(env, trade, user.id, now, "in_person");
  return true;
}

export async function updateTradeStatus(env: Env, user: AuthUser, id: string, next: unknown): Promise<void> {
  if (typeof next !== "string") throw badRequest("Trade status is required");
  const trade = await tradeFor(env, user, id), current = String(trade.status) as TradeStatus;
  if (next === "received" && current === "completed") return;
  const sender = String(trade.sender_user_id) === user.id;
  let status: TradeStatus;
  if (next === "accepted" && ["sent", "countered"].includes(current)) status = "accepted";
  else if (next === "declined" && ["sent", "countered"].includes(current)) status = "declined";
  else if (next === "cancelled" && ["sent", "countered", "accepted"].includes(current)) status = "cancelled";
  else if (next === "disputed" && ["accepted", "sender_sent", "recipient_sent", "both_sent"].includes(current)) status = "disputed";
  else if (next === "sent" && ACTIVE_RESERVATIONS.includes(current)) status = current === "both_sent" ? current : current === (sender ? "recipient_sent" : "sender_sent") ? "both_sent" : sender ? "sender_sent" : "recipient_sent";
  else if (next === "received" && current === "both_sent") {
    const column = sender ? "sender_received" : "recipient_received";
    await env.ACCOUNT_DB.prepare(`UPDATE trades SET ${column}=1, updated_at=? WHERE id=? AND status='both_sent'`).bind(new Date().toISOString(), id).run();
    const receipt = await env.ACCOUNT_DB.prepare("SELECT sender_received, recipient_received FROM trades WHERE id=?").bind(id).first<{ sender_received: number; recipient_received: number }>();
    if (!receipt?.sender_received || !receipt.recipient_received) {
      await env.ACCOUNT_DB.prepare("INSERT INTO trade_events (id, trade_id, actor_user_id, event_type, created_at) VALUES (?, ?, ?, 'received', ?)").bind(crypto.randomUUID(), id, user.id, new Date().toISOString()).run();
      return;
    }
    status = "completed";
  }
  else throw badRequest("That trade action is not available");
  if (status === "accepted") {
    const revision = await env.ACCOUNT_DB.prepare("SELECT lines_json FROM trade_revisions WHERE trade_id=? AND revision_number=?").bind(id, trade.current_revision).first<{ lines_json: string }>();
    if (revision) {
      const currentRevision = await env.ACCOUNT_DB.prepare("SELECT proposer_user_id FROM trade_revisions WHERE trade_id=? AND revision_number=?").bind(id, trade.current_revision).first<{ proposer_user_id: string }>();
      if (currentRevision?.proposer_user_id === user.id) throw badRequest("The other trader must accept this offer");
    }
    const original = JSON.parse(revision!.lines_json) as TradeLine[];
    const fresh = await revisionLines(env, trade, original);
    if (fresh.some((line, index) => {
      const prior = original[index];
      return line.cardUuid !== prior.cardUuid || line.editionUuid !== prior.editionUuid || line.direction !== prior.direction
        || (line.finish ?? "unspecified") !== (prior.finish ?? "unspecified")
        || (prior.condition !== undefined && prior.condition !== line.condition)
        || (prior.language !== undefined && prior.language !== line.language);
    })) throw badRequest("An offered printing, condition or language changed. Create a new offer.");
  }
  const now = new Date().toISOString();
  if (status === "completed") { await applyCompletedTrade(env, trade, user.id, now, "shipping"); return; }
  const changed = await env.ACCOUNT_DB.batch([
    // Starting shipment and starting an in-person handoff are mutually exclusive, even from a stale client.
    env.ACCOUNT_DB.prepare(`UPDATE trades AS t SET status=?, updated_at=? WHERE id=? AND status=? AND current_revision=?
      ${next === "sent" ? "AND " + noHandoff : ""}`).bind(status, now, id, current, trade.current_revision),
    env.ACCOUNT_DB.prepare("INSERT INTO trade_events (id, trade_id, actor_user_id, event_type, created_at) SELECT ?, ?, ?, ?, ? WHERE changes()=1").bind(crypto.randomUUID(), id, user.id, status, now),
  ]);
  if (!changed[0].meta.changes) throw new ApiError("Trade changed; reload before retrying",409,"trade_conflict");
}

async function applyCompletedTrade(env: Env, trade: Record<string, unknown>, actorUserId: string, now: string,
  method: "shipping" | "in_person"): Promise<void> {
  const revision = await env.ACCOUNT_DB.prepare("SELECT lines_json FROM trade_revisions WHERE trade_id=? AND revision_number=?").bind(trade.id, trade.current_revision).first<{ lines_json: string }>();
  if (!revision) throw badRequest("Trade revision is unavailable");
  const lines = JSON.parse(revision.lines_json) as TradeLine[];
  const receipts = new Map<string, TradeLine[]>();
  const balances = new Map<string, { userId: string; line: TradeLine; incoming: number; outgoing: number }>();
  for (const line of lines) {
    const giver = line.direction === "sender_gives" ? String(trade.sender_user_id) : String(trade.recipient_user_id);
    const receiver = line.direction === "sender_gives" ? String(trade.recipient_user_id) : String(trade.sender_user_id);
    // Keep lines separate even when the inventory pool combines prints with
    // different languages or conditions, or both traders give the same card.
    if (!receipts.has(receiver)) receipts.set(receiver, []);
    receipts.get(receiver)!.push(line);
    for (const userId of [giver, receiver]) {
      const key = JSON.stringify([userId, line.editionUuid ? "printing" : "canonical", line.editionUuid ?? line.cardUuid, line.finish ?? "unspecified"]);
      const balance = balances.get(key) ?? { userId, line, incoming: 0, outgoing: 0 };
      if (userId === giver) balance.outgoing += line.quantity;
      else balance.incoming += line.quantity;
      balances.set(key, balance);
    }
  }

  // The claim and every side effect share one D1 batch transaction. Only the request
  // that creates this unique event may write inventory. Snapshot predicates prevent
  // overwriting collection edits or other trades that committed during our reads.
  const eventId = crypto.randomUUID();
  const claimed = "EXISTS (SELECT 1 FROM trade_events WHERE id=?)";
  const guards: D1PreparedStatement[] = [];
  const statements: D1PreparedStatement[] = [];
  const changes = new Map<string, Array<Record<string, unknown>>>();
  for (const { userId, line, incoming, outgoing } of balances.values()) {
    const table = line.editionUuid ? "collection_printing_entries" : "collection_entries";
    const keyColumn = line.editionUuid ? "edition_uuid" : "card_uuid";
    const key = line.editionUuid ?? line.cardUuid;
    const row = await env.ACCOUNT_DB.prepare(`SELECT owned_quantity, proxy_quantity FROM ${table} WHERE user_id=? AND ${keyColumn}=? AND finish=?`).bind(userId, key, line.finish ?? "unspecified").first<{ owned_quantity: number; proxy_quantity: number }>();
    const before = row?.owned_quantity ?? 0, proxy = row?.proxy_quantity ?? 0;
    const after = before - outgoing + incoming;
    if (before < outgoing || after > 9999) {
      if ((await tradeFor(env, { id: actorUserId } as AuthUser, String(trade.id))).status === "completed") return;
      throw badRequest(`${line.cardName} cannot be transferred with the current collection quantities`);
    }
    if (row) {
      guards.push(env.ACCOUNT_DB.prepare(`DELETE FROM trade_events WHERE id=? AND NOT EXISTS (SELECT 1 FROM ${table} WHERE user_id=? AND ${keyColumn}=? AND finish=? AND owned_quantity=? AND proxy_quantity=?)`).bind(eventId, userId, key, line.finish ?? "unspecified", before, proxy));
    } else {
      guards.push(env.ACCOUNT_DB.prepare(`DELETE FROM trade_events WHERE id=? AND EXISTS (SELECT 1 FROM ${table} WHERE user_id=? AND ${keyColumn}=? AND finish=?)`).bind(eventId, userId, key, line.finish ?? "unspecified"));
    }
    if (line.editionUuid) {
      statements.push(env.ACCOUNT_DB.prepare(`INSERT INTO collection_printing_entries (user_id, card_uuid, card_name, edition_uuid, set_prefix, collector_number, owned_quantity, proxy_quantity, updated_at, finish)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${claimed}
        ON CONFLICT(user_id, edition_uuid, finish) DO UPDATE SET owned_quantity=excluded.owned_quantity, updated_at=excluded.updated_at`)
        .bind(userId, line.cardUuid, line.cardName, key, line.setPrefix, line.collectorNumber, after, proxy, now, line.finish ?? "unspecified", eventId));
    } else {
      statements.push(env.ACCOUNT_DB.prepare(`INSERT INTO collection_entries (user_id, card_uuid, card_name, owned_quantity, proxy_quantity, updated_at, finish)
        SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${claimed}
        ON CONFLICT(user_id, card_uuid, finish) DO UPDATE SET owned_quantity=excluded.owned_quantity, updated_at=excluded.updated_at`)
        .bind(userId, line.cardUuid, line.cardName, after, proxy, now, line.finish ?? "unspecified", eventId));
    }
    const list = changes.get(userId) ?? [];
    list.push({ cardUuid: line.cardUuid, cardName: line.cardName, editionUuid: line.editionUuid ?? undefined, finish: line.finish, setPrefix: line.setPrefix ?? undefined, collectorNumber: line.collectorNumber ?? undefined, beforeOwned: before, beforeProxy: proxy, afterOwned: after, afterProxy: proxy });
    changes.set(userId, list);
  }
  for (const line of lines) {
    const binderItem = await env.ACCOUNT_DB.prepare("SELECT quantity FROM binder_items WHERE id=?").bind(line.binderItemId).first<{ quantity: number }>();
    if (!binderItem || binderItem.quantity < line.quantity) {
      if ((await tradeFor(env, { id: actorUserId } as AuthUser, String(trade.id))).status === "completed") return;
      throw badRequest(`${line.cardName} is no longer available in the binder`);
    }
    guards.push(env.ACCOUNT_DB.prepare("DELETE FROM trade_events WHERE id=? AND NOT EXISTS (SELECT 1 FROM binder_items WHERE id=? AND quantity=?)").bind(eventId, line.binderItemId, binderItem.quantity));
    statements.push(binderItem.quantity === line.quantity
      ? env.ACCOUNT_DB.prepare(`DELETE FROM binder_items WHERE id=? AND ${claimed}`).bind(line.binderItemId, eventId)
      : env.ACCOUNT_DB.prepare(`UPDATE binder_items SET quantity=quantity-?, updated_at=? WHERE id=? AND ${claimed}`).bind(line.quantity, now, line.binderItemId, eventId));
  }
  for (const [userId, received] of receipts) {
    const { guard, writes } = await planWishlistReceipt(env.ACCOUNT_DB, userId, received, eventId, now);
    guards.push(guard);
    statements.push(...writes);
  }
  for (const [userId, userChanges] of changes) statements.push(env.ACCOUNT_DB.prepare(`INSERT INTO collection_transactions (id, user_id, source, changes_json, created_at)
    SELECT ?, ?, ?, ?, ? WHERE ${claimed}`).bind(crypto.randomUUID(), userId, `Completed trade ${String(trade.id).slice(0, 8)}`, JSON.stringify(userChanges), now, eventId));
  const sender = actorUserId === trade.sender_user_id;
  const ready = method === "shipping"
    ? "t.status='both_sent' AND t.sender_received=1 AND t.recipient_received=1"
    : `t.status='accepted' AND ${confirmedBy(sender ? "recipient" : "sender")} AND NOT ${confirmedBy(sender ? "sender" : "recipient")}`;
  if (method === "in_person") {
    // The second receipt survives only if the claim, both collections and all history commit.
    statements.push(env.ACCOUNT_DB.prepare(`INSERT INTO trade_events (id,trade_id,actor_user_id,event_type,details_json,created_at)
      SELECT ?,?,?,'in_person_confirmed',json_object('revision',?),? WHERE ${claimed}`)
      .bind(crypto.randomUUID(), trade.id, actorUserId, trade.current_revision, now, eventId));
  }
  const result = await env.ACCOUNT_DB.batch([
    env.ACCOUNT_DB.prepare(`INSERT INTO trade_events (id, trade_id, actor_user_id, event_type, created_at)
      SELECT ?, t.id, ?, 'completed', ? FROM trades t WHERE t.id=? AND t.current_revision=?
        AND t.${sender ? "sender" : "recipient"}_user_id=? AND ${ready}`)
      .bind(eventId, actorUserId, now, trade.id, trade.current_revision, actorUserId),
    // Separate guards keep every statement within D1's bound-parameter limit.
    ...guards,
    env.ACCOUNT_DB.prepare(`UPDATE trades SET status='completed', updated_at=? WHERE id=? AND ${claimed}`)
      .bind(now, trade.id, eventId),
    ...statements,
  ]);
  if (result[guards.length + 1].meta.changes !== 1 && (await tradeFor(env, { id: actorUserId } as AuthUser, String(trade.id))).status !== "completed") {
    throw new ApiError("Trade, wishlist or inventory changed. Refresh and retry confirmation.", 409, "trade_inventory_changed");
  }
}

// Each review row is an absolute target. A lost response can be retried with the
// same receipt, even if the listing has since been edited or removed.
export async function mergeBinderItem(env: Env, user: AuthUser, raw: unknown) {
  const input = raw as BinderMerge;
  if (!input?.item || typeof input.requestId !== "string" || !/^[a-f0-9-]{36}$/.test(input.requestId)
    || typeof input.public !== "boolean" || !Number.isInteger(input.previous)) throw badRequest("Invalid review");
  const db = env.ACCOUNT_DB, uid = user.id;
  const item = parseItem(input.item), event = input.event;
  if (input.listingId !== null && typeof input.listingId !== "string") throw badRequest("Invalid listing");
  if (event !== undefined && (!event || typeof event.id !== "string" || !["public","private"].includes(event.visibility)
    || !Number.isInteger(event.previous))) throw badRequest("Invalid event selection");
  const payload = JSON.stringify([item,input.listingId,input.previous,input.public,input.reserved ?? 0,
    event?.id,event?.visibility,event?.previous]);
  const conflict = () => new ApiError("Binder changed. Reopen the review to check current quantities.", 409, "binder_changed");
  const replay = async () => {
    const row = await db.prepare("SELECT payload FROM binder_merge_receipts WHERE user_id=? AND request_id=?")
      .bind(uid, input.requestId).first<{payload:string}>();
    if (row && row.payload !== payload) throw conflict();
    return !!row;
  };
  if (await replay()) return;
  if (event && env.EVENT_BINDERS_ENABLED !== "true") throw conflict();
  const existing = (await itemsForUser(env, uid)).find(i => i.id === input.listingId);
  const target = item.quantity;
  if ((input.listingId !== null && !existing) || input.previous !== (existing?.quantity ?? 0)
    || (input.reserved ?? 0) !== (existing?.reservedQuantity ?? 0) || target <= (event?.previous ?? input.previous)) {
    if (await replay()) return;
    throw conflict();
  }
  const total = Math.max(input.previous, target + (event ? existing?.reservedQuantity ?? 0 : 0));
  if (total > 999) throw badRequest("Too many copies");
  try {
    if (total > input.previous) await assertOwned(env, uid, { ...item, quantity: total }, existing?.id);
    else if (item.kind === "available") {
      const current = (await effectiveItemsForUser(env,user)).find(i => i.id === existing?.id);
      if (!current || current.quantity - current.reservedQuantity < target) throw conflict();
    }
  } catch (error) {
    if (await replay()) return;
    throw error;
  }
  const now = new Date().toISOString(), id = existing?.id ?? crypto.randomUUID();
  const visible = "COALESCE((SELECT is_public FROM binder_settings WHERE user_id=?),0)=?";
  const identity = [uid,item.kind,item.cardUuid,item.editionUuid,item.finish];
  const pool = "user_id=? AND kind=? AND card_uuid=? AND edition_uuid IS ? AND finish=?";
  const writes = [existing
    ? db.prepare(`UPDATE binder_items SET quantity=?,updated_at=? WHERE id=? AND quantity=? AND ${pool} AND ${visible}
        AND (SELECT COALESCE(SUM(quantity),0) FROM trade_card_reservations WHERE user_id=? AND binder_item_id=?)=?`)
      .bind(total,now,id,input.previous,...identity,uid,Number(input.public),uid,id,input.reserved ?? 0)
    : db.prepare(`INSERT INTO binder_items(id,user_id,kind,card_uuid,edition_uuid,finish,card_name,set_prefix,collector_number,
        quantity,condition,language,accepts_alternatives,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,'Any','Any',?,? WHERE NOT EXISTS(SELECT 1 FROM binder_items WHERE ${pool}) AND ${visible}`)
      .bind(id,...identity,item.cardName,item.setPrefix,item.collectorNumber,total,Number(!item.editionUuid),now,...identity,uid,Number(input.public))];
  if (event) {
    writes.push(db.prepare(`INSERT INTO event_binder_entries(user_id,binder_id,listing_id,quantity)
      SELECT b.user_id,b.id,?,? FROM event_binders b JOIN trade_event_catalog e ON e.id=b.event_id
      WHERE changes()=1 AND b.user_id=? AND b.id=? AND b.visibility=? AND e.publication_state='published'
        AND COALESCE((SELECT quantity FROM event_binder_entries WHERE binder_id=b.id AND listing_id=?),0)=?
      ON CONFLICT(binder_id,listing_id) DO UPDATE SET quantity=excluded.quantity`)
      .bind(id,target,uid,event.id,event.visibility,id,event.previous));
    writes.push(db.prepare("UPDATE event_binders SET updated_at=? WHERE changes()=1 AND id=? AND user_id=?").bind(now,event.id,uid));
  }
  // CHECK(applied=1) aborts the entire batch if any guarded write missed.
  writes.push(db.prepare("INSERT INTO binder_merge_receipts VALUES(?,?,?,changes())").bind(uid,input.requestId,payload));
  try { await db.batch(writes); }
  catch (error) {
    if (await replay()) return;
    if (/constraint/i.test(String(error))) throw conflict();
    throw error;
  }
}
