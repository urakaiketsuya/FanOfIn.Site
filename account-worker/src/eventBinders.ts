import { chicagoOutcome } from "./chicagoFunnel";
import type { BinderItem, EventBinderInput, EventBinderSelection, OwnerEventBinder, TradeEventSummary } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { normalizeDisplayText } from "./content-policy";
import { ApiError, badRequest } from "./errors";
import { effectiveItemsForUser } from "./trading";

const unavailable = () => new ApiError("Event binder not found", 404, "event_binder_not_found");
const changed = () => new ApiError("Event or listings changed. Refresh and try again.", 409, "event_binder_conflict");

export async function listBinderEvents(env: Env, user: AuthUser): Promise<TradeEventSummary[]> {
  const rows = await env.ACCOUNT_DB.prepare(`
    SELECT e.id, e.slug, e.name, e.season, e.region, e.city, e.month, e.verified_omnidex_id verifiedOmnidexId, e.starts_at startsAt,
      e.ends_at endsAt, e.timezone, e.publication_state publicationState, b.visibility binderVisibility
    FROM trade_event_catalog e LEFT JOIN event_binders b ON b.event_id=e.id AND b.user_id=?
    WHERE e.publication_state='published' OR (e.publication_state='archived' AND b.id IS NOT NULL)
    ORDER BY e.season, e.month, e.name, e.id`).bind(user.id).all<TradeEventSummary>();
  return rows.results;
}

function remaining(item: BinderItem): number {
  return Math.max(0, item.quantity - item.reservedQuantity);
}

type SavedBinder = Omit<OwnerEventBinder, "items" | "entries"> & { selections: string };

const savedBinders = `
  SELECT b.id, b.event_id eventId, b.title, b.visibility, b.updated_at updatedAt,
    (SELECT json_group_array(json_object('listingId', listing_id, 'quantity', quantity))
     FROM event_binder_entries WHERE binder_id=b.id AND user_id=b.user_id) selections
  FROM event_binders b JOIN trade_event_catalog e ON e.id=b.event_id
  WHERE b.user_id=?`;

function savedSelection({ selections, ...binder }: SavedBinder): Omit<OwnerEventBinder, "items"> {
  return { ...binder, entries: JSON.parse(selections) };
}

// Export saved caps, including archived and temporarily unavailable listings.
// Listing details are already included in the owner's general binder.
export async function exportEventBinders(env: Env, user: AuthUser) {
  const rows = await env.ACCOUNT_DB.prepare(savedBinders + " ORDER BY b.event_id")
    .bind(user.id).all<SavedBinder>();
  return rows.results.map(savedSelection);
}

export async function getEventBinder(env: Env, user: AuthUser, eventId: string): Promise<OwnerEventBinder> {
  const row = await env.ACCOUNT_DB.prepare(savedBinders + " AND b.event_id=? AND e.publication_state IN ('published','archived')")
    .bind(user.id, eventId).first<SavedBinder>();
  if (!row) throw unavailable();
  const binder = savedSelection(row);
  const items = binder.entries.length ? eventItems(await effectiveItemsForUser(env, user), binder.entries) : [];
  return { ...binder, items };
}

export function eventItems(effective: BinderItem[], entries: EventBinderSelection[]): OwnerEventBinder["items"] {
  const caps = new Map(entries.map(entry => [entry.listingId, entry.quantity]));
  const items: OwnerEventBinder["items"] = [];
  for (const item of effective) {
    const quantity = Math.min(caps.get(item.id) ?? 0, remaining(item));
    if (!quantity) continue;
    const { reservedQuantity: _reserved, ...listing } = item;
    items.push({ ...listing, quantity });
  }
  return items;
}

function parseBinder(value: unknown) {
  const input = value as Partial<EventBinderInput> | null;
  if (!Array.isArray(input?.entries)) throw badRequest("Select event listings");
  const visibility = input.visibility === undefined ? "private" : input.visibility;
  if (visibility !== "private" && visibility !== "public" && visibility !== "archived") throw badRequest("Invalid visibility");
  const title = normalizeDisplayText(input.title ?? "", "Binder title", 80) || null;
  const ids = new Set<string>();
  const entries = input.entries.map(entry => {
    if (!entry || typeof entry.listingId !== "string" || !entry.listingId || ids.has(entry.listingId)
      || !Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 999) {
      throw badRequest("Select each listing once with 1–999 copies");
    }
    ids.add(entry.listingId);
    return { listingId: entry.listingId, quantity: entry.quantity };
  });
  if (visibility === "public" && !entries.length) throw badRequest("Select a listing before publishing");
  return { title, visibility, entries };
}

export async function saveEventBinder(env: Env, user: AuthUser, eventId: string, value: unknown): Promise<void> {
  const { title, visibility, entries } = parseBinder(value);
  const db = env.ACCOUNT_DB;
  if (!await db.prepare("SELECT id FROM trade_event_catalog WHERE id=? AND publication_state='published'")
    .bind(eventId).first()) throw unavailable();

  const listings = new Map((await effectiveItemsForUser(env, user)).map(item => [item.id, item]));
  const checked = entries.map(entry => {
    const item = listings.get(entry.listingId);
    if (!item) throw badRequest("Choose a listing from your binder");
    if (entry.quantity > remaining(item)) throw changed();
    return { ...entry, updatedAt: item.updatedAt, reserved: item.reservedQuantity };
  });

  const candidate = crypto.randomUUID();
  // Replace the complete selection atomically. The unique owner/event key retains the
  // binder ID across retries. Failed guards violate NOT NULL and roll back the batch.
  try {
    await db.batch([
      db.prepare(`INSERT INTO event_binders(id,user_id,event_id,title,visibility,updated_at)
        VALUES (?,?,(SELECT id FROM trade_event_catalog WHERE id=? AND publication_state='published'),?,?,?)
        ON CONFLICT(user_id,event_id) DO UPDATE SET title=excluded.title,
          visibility=excluded.visibility, updated_at=excluded.updated_at`)
        .bind(candidate, user.id, eventId, title, visibility, new Date().toISOString()),
      db.prepare(`DELETE FROM event_binder_entries WHERE user_id=? AND binder_id=(
        SELECT id FROM event_binders WHERE user_id=? AND event_id=?)`).bind(user.id, user.id, eventId),
      db.prepare(`INSERT INTO event_binder_entries(user_id,binder_id,listing_id,quantity)
        SELECT b.user_id, b.id, l.id, json_extract(s.value,'$.quantity')
        FROM event_binders b CROSS JOIN json_each(?) s
        LEFT JOIN binder_items l ON l.user_id=b.user_id AND l.id=json_extract(s.value,'$.listingId')
          AND l.updated_at=json_extract(s.value,'$.updatedAt')
          AND l.quantity >= json_extract(s.value,'$.quantity') + json_extract(s.value,'$.reserved')
          AND json_extract(s.value,'$.reserved')=COALESCE((
            SELECT SUM(r.quantity) FROM trade_card_reservations r
            WHERE r.user_id=b.user_id AND r.binder_item_id=l.id),0)
        WHERE b.user_id=? AND b.event_id=?`).bind(JSON.stringify(checked), user.id, eventId),
    ]);
  } catch (error) {
    if (error instanceof Error && /NOT NULL constraint failed: (event_binders.event_id|event_binder_entries.listing_id)/.test(error.message)) throw changed();
    throw error;
  }
  if (eventId === "2027-03") await chicagoOutcome(env, value, { candidate, publish: visibility === "public" });
}

// Privacy reductions must still work when every selected copy is reserved.
export async function hideEventBinder(env: Env, user: AuthUser, eventId: string, value: unknown): Promise<void> {
  const visibility = (value as { visibility?: unknown } | null)?.visibility;
  if (visibility !== "private" && visibility !== "archived") throw badRequest("Choose private or archived");
  const result = await env.ACCOUNT_DB.prepare(`UPDATE event_binders SET visibility=?, updated_at=?
    WHERE user_id=? AND event_id=? AND event_id IN (SELECT id FROM trade_event_catalog WHERE publication_state='published')`)
    .bind(visibility, new Date().toISOString(), user.id, eventId).run();
  if (!result.meta.changes) throw unavailable();
}

export async function leaveEventBinder(env: Env, user: AuthUser, eventId: string): Promise<void> {
  await env.ACCOUNT_DB.prepare(`DELETE FROM event_binders WHERE user_id=? AND event_id=?
    AND event_id IN (SELECT id FROM trade_event_catalog WHERE publication_state='published')`).bind(user.id, eventId).run();
}
