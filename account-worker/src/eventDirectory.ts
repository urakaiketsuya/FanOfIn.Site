import { matchedOffers, type EventContext, type TradeLine, effectiveBinderItems, type BinderItem, type CollectionCardTracking, type CollectionEntry,
  type EventBinderSelection, type EventCard, type EventDirectory, type EventTrader, type PublicTradeEvent } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { ApiError, badRequest } from "./errors";
import { eventItems } from "./eventBinders";
import { mapItem } from "./trading";

const missing = () => new ApiError("Event or binder unavailable", 404, "event_unavailable");
const pageSize = 12;

// Every query, including counts and direct reads, starts from the same event membership.
// General binder publication is independent of consent to appear at an event.
const visible = `WITH visible AS (
  SELECT b.id, b.event_id, b.user_id, b.title, b.updated_at, u.display_name
  FROM event_binders b
  JOIN trade_event_catalog e ON e.id=b.event_id AND e.publication_state='published'
  JOIN users u ON u.id=b.user_id AND u.profile_discoverable=1
  WHERE b.visibility='public' AND (?1 IS NULL OR e.slug=?1)
    AND NOT EXISTS (SELECT 1 FROM user_blocks x WHERE
      (x.blocker_user_id=?2 AND x.blocked_user_id=b.user_id) OR
      (x.blocker_user_id=b.user_id AND x.blocked_user_id=?2))
    AND EXISTS (SELECT 1 FROM event_binder_entries x WHERE x.binder_id=b.id AND x.user_id=b.user_id)
)`;

const events = `${visible}
  SELECT e.id, e.slug, e.name, e.season, e.month, e.city, e.region, e.timezone,
    e.starts_at startsAt, e.ends_at endsAt,
    (SELECT COUNT(*) FROM visible v WHERE v.event_id=e.id) binderCount
  FROM trade_event_catalog e WHERE e.publication_state='published' AND (?1 IS NULL OR e.slug=?1)
  ORDER BY e.season,e.month,e.name,e.id`;

export async function publicEvents(env: Env, viewer: AuthUser | null) {
  return (await env.ACCOUNT_DB.prepare(events).bind(null, viewer?.id ?? null).all<PublicTradeEvent>()).results;
}

const scoped = (paged: boolean, matching: boolean) => `${visible}, scoped AS (
  SELECT * FROM visible WHERE ?3 IS NULL OR id=?3 ${matching ? "OR user_id=?2" : ""} ORDER BY id
  ${paged ? `LIMIT ${pageSize} OFFSET (
    SELECT MIN(?4, MAX(0, COUNT(*)-1) / ${pageSize}) * ${pageSize} FROM visible
  )` : ""}
), cards AS MATERIALIZED (
  SELECT DISTINCT s.user_id, s.id binder_id, l.kind, l.card_uuid
  FROM scoped s CROSS JOIN event_binder_entries x ON x.binder_id=s.id AND x.user_id=s.user_id
  CROSS JOIN binder_items l ON l.id=x.listing_id AND l.user_id=s.user_id
  ${matching ? `WHERE l.card_uuid IN (
    SELECT m.card_uuid FROM visible v JOIN event_binder_entries e ON e.binder_id=v.id
    JOIN binder_items m ON m.id=e.listing_id WHERE v.user_id=?2
  )` : ""}
)`;

type Pool = {
  inventory: CollectionEntry[];
  tracking: CollectionCardTracking[];
  listings: BinderItem[];
  caps: EventBinderSelection[];
};

// Explicit allowlist. No account, general listing, reservation or inventory identifiers.
function publicCard(item: Omit<BinderItem, "reservedQuantity">): EventCard {
  const { cardUuid, cardName, editionUuid, kind, quantity, finish, setPrefix,
    collectorNumber, condition, language, acceptsAlternatives } = item;
  return { cardUuid, cardName, editionUuid, kind, quantity, finish, setPrefix,
    collectorNumber, condition, language, acceptsAlternatives };
}

export async function eventDirectory(env: Env, viewer: AuthUser | null, slug: string, id: string | undefined,
  params: URLSearchParams): Promise<EventDirectory> {
  const kind = id ? null : params.get("kind");
  const query = id ? "" : (params.get("q") ?? "").trim().toLowerCase();
  const page = id ? 1 : Number(params.get("page") ?? 1);
  if (query.length > 120 || (kind !== null && kind !== "available" && kind !== "wanted")
      || !Number.isSafeInteger(page) || page < 1) throw badRequest("Invalid directory filters");

  const matching = !id && !!viewer && params.get("matches") === "1";
  const paged = !matching && !id && !query && !kind;
  const { event, mine, owners, itemsFor } = await load(env, viewer?.id ?? null, slug, id, paged, page, matching);
  const self = matching && owners.results.find(row => row.user_id === viewer!.id);
  const own = self ? itemsFor(self.user_id) : [];
  const results: EventTrader[] = [];
  for (const row of owners.results) {
    if (matching && (!self || self.id === row.id)) continue;
    const items = itemsFor(row.user_id);
    const match = matching ? compare(own, items) : undefined;
    if (match && !match.give.length && !match.receive.length) continue;
    const displayName = String(row.display_name);
    const traderMatch = displayName.toLowerCase().includes(query);
    const matches = items.filter(item => (!kind || item.kind === kind) && (traderMatch || item.cardName.toLowerCase().includes(query)));
    if (!matches.length && (kind || !traderMatch)) continue;
    const available = items.filter(item => item.kind === "available").length;
    results.push({ match, id: String(row.id), displayName, title: row.title as string | null,
      updatedAt: String(row.updated_at), available, wanted: items.length - available,
      items: match ? [] : (id ? items : matches.slice(0, 3)).map(publicCard) });
  }
  if (matching) {
    const mutual = (t: EventTrader) => Number(!!t.match!.give.length && !!t.match!.receive.length);
    const count = (t: EventTrader) => new Set([...t.match!.give, ...t.match!.receive].map(i => i.cardUuid)).size;
    results.sort((a,b) => mutual(b)-mutual(a) || count(b)-count(a) || a.id.localeCompare(b.id));
  }
  const total = paged ? event.binderCount : results.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  return { canRecordMeeting: id && viewer ? owners.results[0].user_id !== viewer.id : undefined,
    matching: matching ? { binderId: self ? String(self.id) : null } : undefined, event, total, pages, page: current,
    traders: paged ? results : results.slice((current - 1) * pageSize, current * pageSize),
    viewer: !viewer ? "visitor" : mine.results.length ? "edit" : "create" };
}

async function load(env: Env, viewerId: string | null, slug: string, id: string | undefined,
  paged: boolean, page: number, matching: boolean) {
  const db = env.ACCOUNT_DB;

  const scope = (sql: string) => db.prepare(scoped(paged, matching) + sql).bind(slug, viewerId, id ?? null, ...(paged ? [page - 1] : []));
  // One D1 snapshot. Include sibling listings for the same card only for allocation.
  // Unfiltered pages fetch just their owners. With filters, compute availability
  // before matching and pagination so a reserved card cannot produce a hit.
  const [catalog, mine, owners, rows] = await db.batch<Record<string, unknown>>([
    db.prepare(events).bind(slug, viewerId),
    db.prepare("SELECT 1 FROM event_binders b JOIN trade_event_catalog e ON b.event_id=e.id WHERE e.slug=? AND b.user_id=?")
      .bind(slug, viewerId),
    scope(" SELECT id,user_id,title,display_name,updated_at FROM scoped ORDER BY id"),
    // Share the card selection across branches. Group at most 64 listings or
    // inventory rows per JSON value. Tracking can be large, so keep it separate.
    scope(`
    SELECT c.user_id, 'listing' source, json_group_array(json_array(
      l.id,l.kind,l.card_uuid,l.card_name,l.edition_uuid,l.finish,l.set_prefix,l.collector_number,
      l.quantity,l.condition,l.language,l.accepts_alternatives,l.updated_at,x.quantity,COALESCE(r.reserved,0)
    )) payload
    FROM cards c CROSS JOIN binder_items l USING(user_id,card_uuid,kind)
    LEFT JOIN event_binder_entries x ON x.binder_id=c.binder_id AND x.listing_id=l.id
    LEFT JOIN (
      SELECT user_id,binder_item_id,SUM(quantity) reserved FROM trade_card_reservations
      WHERE user_id IN (SELECT user_id FROM scoped) GROUP BY user_id,binder_item_id
    ) r ON r.binder_item_id=l.id AND r.user_id=l.user_id
    WHERE x.quantity IS NOT NULL OR l.kind='available'
    GROUP BY c.user_id, l.rowid / 64
    UNION ALL
    SELECT c.user_id,'inventory',json_group_array(json_array(c.card_uuid,NULL,i.finish,i.owned_quantity))
      FROM cards c CROSS JOIN collection_entries i USING(user_id,card_uuid)
      WHERE c.kind='available' GROUP BY c.user_id, i.rowid / 64
    UNION ALL
    SELECT c.user_id,'inventory',json_group_array(json_array(c.card_uuid,i.edition_uuid,i.finish,i.owned_quantity))
      FROM cards c CROSS JOIN collection_printing_entries i USING(user_id,card_uuid)
      WHERE c.kind='available' GROUP BY c.user_id, i.rowid / 64
    UNION ALL
    SELECT c.user_id,'tracking',json_array(c.card_uuid,json(assignments_json),json(loans_json))
      FROM cards c CROSS JOIN collection_card_tracking USING(user_id,card_uuid) WHERE c.kind='available'`),
  ]);
  const event = catalog.results[0] as unknown as PublicTradeEvent;
  if (!event || (id && !owners.results.length)) throw missing();

  const pools = new Map<unknown, Pool>();
  for (const row of owners.results) pools.set(row.user_id, { inventory: [], tracking: [], listings: [], caps: [] });
  for (const { user_id, source, payload } of rows.results) {
    const pool = pools.get(user_id)!;
    const data = JSON.parse(String(payload));
    if (source === "inventory") {
      for (const [cardUuid, edition, finish, ownedQuantity] of data) {
        pool.inventory.push({ cardUuid, editionUuid: edition ?? undefined, finish, ownedQuantity,
          cardName: "", updatedAt: "", proxyQuantity: 0 });
      }
    } else if (source === "tracking") {
      const [cardUuid, assignments, loans] = data;
      pool.tracking.push({ cardUuid, assignments, loans,
        cardName: "", mightOwn: false, updatedAt: "", revision: 0 });
    } else {
      for (const [id, kind, card_uuid, card_name, edition_uuid, finish, set_prefix, collector_number,
        quantity, condition, language, accepts_alternatives, updated_at, cap, reserved] of data) {
        pool.listings.push(mapItem({ id, kind, card_uuid, card_name, edition_uuid, finish, set_prefix,
          collector_number, quantity, condition, language, accepts_alternatives, updated_at }, reserved));
        if (cap != null) pool.caps.push({ listingId: id, quantity: cap });
      }
    }
  }

  function itemsFor(userId: unknown) {
    const pool = pools.get(userId)!;
    return eventItems(effectiveBinderItems(pool.inventory, pool.tracking, pool.listings), pool.caps)
      .map(i => ({ ...i, reservedQuantity: 0 }));
  }
  return { event, mine, owners, itemsFor };
}

function compare(own: BinderItem[], other: BinderItem[]) {
  const line = (item: BinderItem) => ({ ...publicCard(item), id: item.id });
  return { give: matchedOffers(own, other).map(line), receive: matchedOffers(other, own).map(line) };
}

export async function eventPartner(env: Env, sender: string, context: EventContext,
  lines: { binderItemId: string; quantity: number }[], expected?: string) {
  const conflict = () => new ApiError("Event match changed. Review quantities or refresh matches.", 409, "match_changed");
  if (env.EVENT_BINDERS_ENABLED !== "true" || typeof context.slug !== "string" ||
      typeof context.recipientBinder !== "string" || !context.recipientBinder) throw conflict();
  const { owners, itemsFor } = await load(env, sender, context.slug, context.recipientBinder, false, 1, true);
  const me = owners.results.find(row => row.user_id === sender && row.id === context.senderBinder);
  const partner = owners.results.find(row => row.user_id !== sender && row.id === context.recipientBinder);
  if (!me || !partner || (expected && partner.user_id !== expected)) throw conflict();
  const match = compare(itemsFor(sender), itemsFor(partner.user_id));
  const matched = new Map([...match.give, ...match.receive].map(item => [item.id, item]));
  const giving = new Set(match.give.map(item => item.id));
  const snapshot = lines.map(({ binderItemId, quantity }): TradeLine => {
    const item = matched.get(binderItemId);
    if (!item || quantity > item.quantity) throw conflict();
    const { cardUuid, cardName, editionUuid, finish, setPrefix, collectorNumber } = item;
    return { direction: giving.has(binderItemId) ? "sender_gives" : "recipient_gives",
      binderItemId, quantity, cardUuid, cardName, editionUuid, finish, setPrefix, collectorNumber };
  });
  return { id: String(partner.user_id), lines: snapshot };
}

export async function requireMeetingPartner(env: Env, user: AuthUser, slug: string, binderId: string) {
  if (env.EVENT_BINDERS_ENABLED !== "true" || !slug || !binderId ||
    !await env.ACCOUNT_DB.prepare(visible + " SELECT 1 FROM visible WHERE id=?3 AND user_id<>?2")
      .bind(slug, user.id, binderId).first()) throw missing();
}
