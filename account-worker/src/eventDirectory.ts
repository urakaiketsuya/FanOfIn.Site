import { effectiveBinderItems, type BinderItem, type CollectionCardTracking, type CollectionEntry,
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

const scoped = (paged: boolean) => `${visible}, scoped AS (
  SELECT * FROM visible WHERE ?3 IS NULL OR id=?3 ORDER BY id
  ${paged ? `LIMIT ${pageSize} OFFSET (
    SELECT MIN(?4, MAX(0, COUNT(*)-1) / ${pageSize}) * ${pageSize} FROM visible
  )` : ""}
), selected AS (
  SELECT s.user_id, s.id binder_id, l.card_uuid, l.id listing_id, x.quantity cap
  FROM scoped s JOIN event_binder_entries x ON x.binder_id=s.id AND x.user_id=s.user_id
  JOIN binder_items l ON l.id=x.listing_id AND l.user_id=s.user_id
), cards AS (SELECT DISTINCT user_id,card_uuid FROM selected)`;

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

  const db = env.ACCOUNT_DB;
  const viewerId = viewer?.id ?? null;
  const paged = !id && !query && !kind;
  const scope = (sql: string) => db.prepare(scoped(paged) + sql).bind(slug, viewerId, id ?? null, ...(paged ? [page - 1] : []));
  // One D1 snapshot. Include sibling listings for the same card only for allocation.
  // Unfiltered pages fetch just their owners. With filters, compute availability
  // before matching and pagination so a reserved card cannot produce a hit.
  const [catalog, mine, owners, inventory, tracking, listings] = await db.batch<Record<string, unknown>>([
    db.prepare(events).bind(slug, viewerId),
    db.prepare("SELECT 1 FROM event_binders b JOIN trade_event_catalog e ON b.event_id=e.id WHERE e.slug=? AND b.user_id=?")
      .bind(slug, viewerId),
    scope(" SELECT id,user_id,title,display_name,updated_at FROM scoped ORDER BY id"),
    scope(` SELECT user_id, card_uuid, NULL edition_uuid, finish, owned_quantity FROM cards JOIN collection_entries USING(user_id,card_uuid)
      UNION ALL SELECT user_id, card_uuid, edition_uuid, finish, owned_quantity FROM cards JOIN collection_printing_entries USING(user_id,card_uuid)`),
    scope(` SELECT user_id,card_uuid,assignments_json,loans_json FROM cards JOIN collection_card_tracking USING(user_id,card_uuid)`),
    scope(` SELECT l.*, x.cap, COALESCE(r.reserved,0) reserved FROM cards c
      JOIN binder_items l ON l.user_id=c.user_id AND l.card_uuid=c.card_uuid
      LEFT JOIN selected x ON x.listing_id=l.id AND x.user_id=l.user_id
      LEFT JOIN (SELECT user_id,binder_item_id,SUM(quantity) reserved FROM trade_card_reservations
        WHERE user_id IN (SELECT user_id FROM scoped) GROUP BY user_id,binder_item_id) r
        ON r.binder_item_id=l.id AND r.user_id=l.user_id
      WHERE x.cap IS NOT NULL OR l.kind='available'`),
  ]);
  const event = catalog.results[0] as unknown as PublicTradeEvent;
  if (!event || (id && !owners.results.length)) throw missing();

  const pools = new Map<unknown, Pool>();
  for (const row of owners.results) pools.set(row.user_id, { inventory: [], tracking: [], listings: [], caps: [] });
  for (const row of inventory.results) {
    pools.get(row.user_id)!.inventory.push({
      cardUuid: String(row.card_uuid), editionUuid: row.edition_uuid ? String(row.edition_uuid) : undefined,
      finish: row.finish as CollectionEntry["finish"], ownedQuantity: Number(row.owned_quantity),
      cardName: "", updatedAt: "", proxyQuantity: 0,
    });
  }
  for (const row of tracking.results) {
    pools.get(row.user_id)!.tracking.push({
      cardUuid: String(row.card_uuid), assignments: JSON.parse(String(row.assignments_json)), loans: JSON.parse(String(row.loans_json)),
      cardName: "", mightOwn: false, updatedAt: "", revision: 0,
    });
  }
  for (const row of listings.results) {
    const pool = pools.get(row.user_id)!;
    pool.listings.push(mapItem(row, Number(row.reserved)));
    if (row.cap != null) pool.caps.push({ listingId: String(row.id), quantity: Number(row.cap) });
  }

  const results: EventTrader[] = [];
  for (const row of owners.results) {
    const pool = pools.get(row.user_id)!;
    const items = eventItems(effectiveBinderItems(pool.inventory, pool.tracking, pool.listings), pool.caps);
    const displayName = String(row.display_name);
    const traderMatch = displayName.toLowerCase().includes(query);
    const matches = items.filter(item => (!kind || item.kind === kind) && (traderMatch || item.cardName.toLowerCase().includes(query)));
    if (!matches.length && (kind || !traderMatch)) continue;
    const available = items.filter(item => item.kind === "available").length;
    results.push({ id: String(row.id), displayName, title: row.title as string | null,
      updatedAt: String(row.updated_at), available, wanted: items.length - available,
      items: (id ? items : matches.slice(0, 3)).map(publicCard) });
  }
  const total = paged ? event.binderCount : results.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  return { event, total, pages, page: current,
    traders: paged ? results : results.slice((current - 1) * pageSize, current * pageSize),
    viewer: !viewer ? "visitor" : mine.results.length ? "edit" : "create" };
}
