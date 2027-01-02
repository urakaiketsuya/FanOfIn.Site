import { eventDayOpen, binderItemsMatch, matchedOffers, type EventContext, type TradeLine, effectiveBinderItems, type BinderItem, type CollectionCardTracking, type CollectionEntry,
  type EventBinderSelection, type EventCard, type EventDirectory, type EventTrader, type PublicTradeEvent } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { ApiError, badRequest } from "./errors";
import { eventItems, getEventBinder } from "./eventBinders";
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
    e.verified_omnidex_id verifiedOmnidexId, e.starts_at startsAt, e.ends_at endsAt,
    (SELECT COUNT(*) FROM visible v WHERE v.event_id=e.id) binderCount
  FROM trade_event_catalog e WHERE e.publication_state='published' AND (?1 IS NULL OR e.slug=?1)
  ORDER BY e.season,e.month,e.name,e.id`;

const hasBinder = "SELECT 1 FROM event_binders b JOIN trade_event_catalog e ON b.event_id=e.id WHERE e.slug=? AND b.user_id=?";

export async function publicEvents(env: Env, viewer: AuthUser | null) {
  const { results } = await env.ACCOUNT_DB.prepare(events).bind(null, viewer?.id ?? null).all<PublicTradeEvent>();
  return results.map(event => ({ ...event, dayActive: eventDayOpen(event) }));
}

// Opposite list kinds are necessary for a match. Keep all shared-card listings
// for candidates so filters, counts, sibling allocation and exact printing checks
// still operate on the same data. Always include the visible viewer.
const scoped = (paged: boolean, matching: boolean) => `${visible}, scoped AS (
  SELECT * FROM visible WHERE ?3 IS NULL OR id=?3 ${matching ? "OR user_id=?2" : ""} ORDER BY id
  ${paged ? `LIMIT ${pageSize} OFFSET (
    SELECT MIN(?4, MAX(0, COUNT(*)-1) / ${pageSize}) * ${pageSize} FROM visible
  )` : ""}
)${matching ? `, viewer_cards AS MATERIALIZED (
  SELECT DISTINCT m.card_uuid, CASE m.kind WHEN 'wanted' THEN 'available' ELSE 'wanted' END opposite
  FROM scoped v CROSS JOIN event_binder_entries e ON e.binder_id=v.id
  CROSS JOIN binder_items m ON m.id=e.listing_id WHERE v.user_id=?2
), candidates AS MATERIALIZED (
  SELECT s.* FROM scoped s WHERE s.user_id=?2 OR EXISTS (
    SELECT 1 FROM event_binder_entries e CROSS JOIN binder_items b ON b.id=e.listing_id
    WHERE e.binder_id=s.id AND (b.card_uuid,b.kind) IN (SELECT card_uuid,opposite FROM viewer_cards)
  )
)` : ""}`;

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

  if (!id && params.get("day") === "1") {
    // A personal day view does not need to load other traders’ cards or matches.
    const db = env.ACCOUNT_DB;
    const [catalog, mine] = await db.batch<PublicTradeEvent>([
      db.prepare(events).bind(slug, viewer?.id ?? null),
      db.prepare(hasBinder).bind(slug, viewer?.id ?? null),
    ]);
    const event = catalog.results[0];
    if (!event) throw missing();
    const binder = viewer && mine.results.length && eventDayOpen(event) ? await getEventBinder(env, viewer, event.id) : null;
    event.dayActive = eventDayOpen(event);
    return { event, traders: [], total: 0, pages: 1, page: 1,
      viewer: !viewer ? "visitor" : mine.results.length ? "edit" : "create",
      dayBinder: binder && event.dayActive ? { visibility: binder.visibility, items: binder.items.map(publicCard) } : undefined };
  }

  const matching = !id && !!viewer && params.get("matches") === "1";
  const paged = !matching && !id && !query && !kind;
  const { event, mine, owners, itemsFor } = await load(env, viewer?.id ?? null, slug, id, paged, page, matching);
  event.dayActive = eventDayOpen(event);
  const self = matching && owners.results.find(row => row.user_id === viewer!.id);
  const own = self ? itemsFor(self.user_id) : [];
  // Rank by existence, not quantities. Every feasible edge belongs to a
  // card with positive flow because capacities never cross card UUIDs.
  const byCard = new Map<string, BinderItem[]>();
  for (const item of own) {
    const group = byCard.get(item.cardUuid);
    if (group) group.push(item);
    else byCard.set(item.cardUuid, [item]);
  }
  const results: { trader: EventTrader; userId: unknown; mutual: boolean; count: number }[] = [];
  for (const row of owners.results) {
    if (matching && (!self || self.id === row.id)) continue;
    const items = itemsFor(row.user_id);
    const displayName = String(row.display_name);
    const traderMatch = displayName.toLowerCase().includes(query);
    const matches = items.filter(item => (!kind || item.kind === kind) && (traderMatch || item.cardName.toLowerCase().includes(query)));
    if (!matches.length && (kind || !traderMatch)) continue;
    let give = false, receive = false;
    const distinct = new Set<string>();
    if (matching) {
      for (const item of items) {
        const candidates = byCard.get(item.cardUuid);
        if (!candidates) continue;
        if (item.kind === "wanted") {
          if (!candidates.some(offer => binderItemsMatch(offer, item))) continue;
          give = true;
        } else {
          if (!candidates.some(want => binderItemsMatch(item, want))) continue;
          receive = true;
        }
        distinct.add(item.cardUuid);
      }
      if (!distinct.size) continue;
    }
    const available = items.filter(item => item.kind === "available").length;
    const trader: EventTrader = { id: String(row.id), displayName, title: row.title as string | null,
      updatedAt: String(row.updated_at), available, wanted: items.length - available,
      items: matching ? [] : (id ? items : matches.slice(0, 3)).map(publicCard) };
    results.push({ trader, userId: row.user_id, mutual: give && receive, count: distinct.size });
  }
  if (matching) {
    results.sort((a,b) => Number(b.mutual)-Number(a.mutual) || b.count-a.count || a.trader.id.localeCompare(b.trader.id));
  }
  const total = paged ? event.binderCount : results.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages);
  const selected = paged ? results : results.slice((current - 1) * pageSize, current * pageSize);
  const traders = selected.map(({ trader, userId }) =>
    matching ? { match: compare(own, itemsFor(userId)), ...trader } : trader);
  return { canRecordMeeting: id && viewer ? owners.results[0].user_id !== viewer.id : undefined,
    matching: matching ? { binderId: self ? String(self.id) : null } : undefined, event, total, pages, page: current,
    traders,
    viewer: !viewer ? "visitor" : mine.results.length ? "edit" : "create" };
}

async function load(env: Env, viewerId: string | null, slug: string, id: string | undefined,
  paged: boolean, page: number, matching: boolean) {
  const db = env.ACCOUNT_DB;

  const scope = (sql: string) => db.prepare(scoped(paged, matching) + sql).bind(slug, viewerId, id ?? null, ...(paged ? [page - 1] : []));
  const source = matching ? "candidates" : "scoped";
  // For matches, probe the owner/card index for the viewer's cards and
  // verify consent by listing ID. Search walks each binder's selections once.
  const selected = matching ? `FROM ${source} s
    CROSS JOIN binder_items l ON l.user_id=s.user_id AND l.card_uuid IN (SELECT card_uuid FROM viewer_cards)
    CROSS JOIN event_binder_entries x ON x.binder_id=s.id AND x.listing_id=l.id`
    : `FROM ${source} s
    CROSS JOIN event_binder_entries x ON x.binder_id=s.id
    CROSS JOIN binder_items l ON l.id=x.listing_id AND l.user_id=s.user_id`;
  // Collect only keys needing extra allocation data while packing each chunk.
  // The second offer may be private and consume the same stock.
  const needsExtra = `l.kind='available' AND (
    EXISTS (SELECT 1 FROM collection_printing_entries p WHERE p.user_id=s.user_id)
    OR EXISTS (SELECT 1 FROM collection_card_tracking t WHERE t.user_id=s.user_id)
    OR EXISTS (SELECT 1 FROM binder_items b WHERE b.user_id=s.user_id
      AND b.card_uuid=l.card_uuid AND b.kind='available' LIMIT 1 OFFSET 1))`;
  // At most three canonical finishes. Read them with the selected offer;
  // printing and tracking records have no such bound.
  const owned = `CASE WHEN l.kind='available' THEN (
    SELECT json_group_array(json_array(i.owned_quantity,i.finish)) FROM collection_entries i
    WHERE i.user_id=l.user_id AND i.card_uuid=l.card_uuid
  ) END`;
  // One D1 snapshot. Include sibling listings for the same card only for allocation.
  // Unfiltered pages fetch just their owners. With filters, compute availability
  // before matching and pagination so a reserved card cannot produce a hit.
  const [catalog, mine, owners, rows] = await db.batch<Record<string, unknown>>([
    db.prepare(events).bind(slug, viewerId),
    db.prepare(hasBinder)
      .bind(slug, viewerId),
    scope(" SELECT id,user_id,title,display_name,updated_at FROM scoped ORDER BY id"),
    // Bound each JSON chunk by rowid range. Keep large tracking records separate.
    scope(`, reservations AS (
      SELECT user_id,binder_item_id,SUM(quantity) reserved FROM trade_card_reservations
      WHERE user_id IN (SELECT user_id FROM scoped) GROUP BY user_id,binder_item_id
    ), packed AS MATERIALIZED (
    SELECT s.id,s.user_id,json_group_array(l.card_uuid) FILTER (WHERE ${needsExtra}) keys_json,
    json_group_array(
      CASE WHEN l.edition_uuid IS NULL AND l.finish='unspecified' AND l.set_prefix IS NULL
        AND l.collector_number IS NULL AND l.condition='Any' AND l.language='Any' AND l.accepts_alternatives=1
      THEN json_array(l.id,l.kind='available',l.card_uuid,l.card_name,l.quantity,x.quantity,COALESCE(r.reserved,0),${owned})
      ELSE json_array(l.id,l.kind='available',l.card_uuid,l.card_name,l.quantity,x.quantity,COALESCE(r.reserved,0),${owned},
        l.edition_uuid,l.finish,l.set_prefix,l.collector_number,l.condition,l.language,l.accepts_alternatives)
      END
    ) payload
    ${selected}
    LEFT JOIN reservations r ON r.binder_item_id=l.id AND r.user_id=l.user_id
    GROUP BY s.user_id, l.rowid / 256
    ), extra AS MATERIALIZED (
      SELECT DISTINCT p.id,p.user_id,k.value card_uuid
      FROM packed p CROSS JOIN json_each(p.keys_json) k
    )
    SELECT user_id,'listing' source,payload FROM packed
    UNION ALL
    SELECT s.user_id,'listing',json_group_array(json_array(
      l.id,1,l.card_uuid,'',l.quantity,NULL,COALESCE(r.reserved,0),NULL,l.edition_uuid,l.finish))
    FROM extra s CROSS JOIN binder_items l ON l.user_id=s.user_id AND l.card_uuid=s.card_uuid AND l.kind='available'
    LEFT JOIN reservations r ON r.binder_item_id=l.id AND r.user_id=l.user_id
    WHERE NOT EXISTS (SELECT 1 FROM event_binder_entries x WHERE x.binder_id=s.id AND x.listing_id=l.id)
    GROUP BY s.user_id, l.rowid / 256
    UNION ALL
    SELECT s.user_id,'inventory',json_group_array(json_array(i.card_uuid,i.owned_quantity,i.finish,i.edition_uuid))
      FROM extra s CROSS JOIN collection_printing_entries i USING(user_id,card_uuid)
      GROUP BY s.user_id, i.rowid / 64
    UNION ALL
    SELECT s.user_id,'tracking',json_array(i.card_uuid,json(assignments_json),json(loans_json))
      FROM extra s CROSS JOIN collection_card_tracking i USING(user_id,card_uuid)`),
  ]);
  const event = catalog.results[0] as unknown as PublicTradeEvent;
  if (!event || (id && !owners.results.length)) throw missing();

  // Keep the single D1 snapshot packed. Decode one trader at a time,
  // including a second pass for the few traders on the requested match page.
  const packed = new Map<unknown, typeof rows.results>();
  for (const row of rows.results) {
    const chunks = packed.get(row.user_id);
    if (chunks) chunks.push(row);
    else packed.set(row.user_id, [row]);
  }

  function itemsFor(userId: unknown) {
    const pool: Pool = { inventory: [], tracking: [], listings: [], caps: [] };
    const canonical = new Set<string>();
    for (const { source, payload } of packed.get(userId) ?? []) {
      const data = JSON.parse(String(payload));
      if (source === "inventory") {
        for (const [cardUuid, ownedQuantity, finish, edition] of data) {
          pool.inventory.push({ cardUuid, editionUuid: edition ?? undefined, finish: finish ?? "unspecified", ownedQuantity,
            cardName: "", updatedAt: "", proxyQuantity: 0 });
        }
      } else if (source === "tracking") {
        const [cardUuid, assignments, loans] = data;
        pool.tracking.push({ cardUuid, assignments, loans,
          cardName: "", mightOwn: false, updatedAt: "", revision: 0 });
      } else {
        // The compact form omits only default printing and preference fields.
        for (const [id, available, card_uuid, card_name, quantity, cap, reserved, entries,
          edition_uuid, finish, set_prefix, collector_number, condition = "Any", language = "Any", accepts_alternatives = 1] of data) {
          if (entries && !canonical.has(card_uuid)) {
            canonical.add(card_uuid);
            for (const [ownedQuantity, poolFinish] of entries) {
              pool.inventory.push({ cardUuid: card_uuid, finish: poolFinish, ownedQuantity,
                cardName: "", updatedAt: "", proxyQuantity: 0 });
            }
          }
          pool.listings.push(mapItem({ id, kind: available ? "available" : "wanted", card_uuid, card_name,
            edition_uuid, finish, set_prefix, collector_number, quantity, condition, language,
            accepts_alternatives, updated_at: "" }, reserved));
          if (cap != null) pool.caps.push({ listingId: id, quantity: cap });
        }
      }
    }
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
  const { event, owners, itemsFor } = await load(env, sender, context.slug, context.recipientBinder, false, 1, true);
  const me = owners.results.find(row => row.user_id === sender && row.id === context.senderBinder);
  const partner = owners.results.find(row => row.user_id !== sender && row.id === context.recipientBinder);
  if (!me || !partner || (expected && partner.user_id !== expected)) throw conflict();
  const match = compare(itemsFor(sender), itemsFor(partner.user_id));
  const matched = new Map([...match.give, ...match.receive].map(item => [item.id, item]));
  const giving = new Set(match.give.map(item => item.id));
  const snapshot = lines.map(({ binderItemId, quantity }): TradeLine => {
    const item = matched.get(binderItemId);
    if (!item || quantity > item.quantity) throw conflict();
    const { cardUuid, cardName, editionUuid, finish, setPrefix, collectorNumber, condition, language } = item;
    return { direction: giving.has(binderItemId) ? "sender_gives" : "recipient_gives",
      binderItemId, quantity, cardUuid, cardName, editionUuid, finish, setPrefix, collectorNumber, condition, language };
  });
  return { id: String(partner.user_id), slug: event.slug, lines: snapshot };
}

export async function requireMeetingPartner(env: Env, user: AuthUser, slug: string, binderId: string) {
  if (env.EVENT_BINDERS_ENABLED !== "true" || !slug || !binderId ||
    !await env.ACCOUNT_DB.prepare(visible + " SELECT 1 FROM visible WHERE id=?3 AND user_id<>?2")
      .bind(slug, user.id, binderId).first()) throw missing();
}
