import { eventDirectory } from "../../src/eventDirectory";
import type { AuthUser } from "../../src/auth";
import assert from "node:assert/strict";
import type { Trade, EventDirectory, PublicTradeEvent, OwnerEventBinder, TradeEventSummary } from "@gatcg/shared";
import { createSessionForUser, type Env } from "../../src/auth";
import worker from "../../src/index";

export async function eventBinderChecks(base: Env) {
  const origin = "http://localhost:5173";
  const env = { ...base, ALLOWED_ORIGINS: origin, EVENT_BINDERS_ENABLED: "true",
    WRITE_RATE_LIMITER: { limit: async () => ({ success: true }) } } as Env;
  const db = env.ACCOUNT_DB;
  async function client(id?: string) {
    const cookie = id ? (await createSessionForUser(env, id)).cookie.split(";")[0] : "";
    return async function request<T = unknown>(path: string, method = "GET", data?: unknown, status: number | ((code: number) => void) = 200) {
      const response = await worker.fetch(new Request("http://localhost:8788/v1/" + (path.startsWith("trade/") || path.startsWith("binders/") ? path : "me/" + path), {
        method, headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      }), env);
      const text = await response.text();
      if (typeof status === "function") status(response.status);
      else assert.equal(response.status, status, method + " " + path + ": " + text);
      return JSON.parse(text) as T;
    };
  }

  for (const id of ["event-owner", "event-partner"]) {
    await db.prepare(`INSERT INTO users(id,google_subject,email,display_name,profile_slug,profile_discoverable,created_at,updated_at)
      VALUES(?,?,?,?,?,1,'now','now')`).bind(id, id, id + "@test", id, id).run();
  }
  await db.prepare(`INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at,finish)
    VALUES('event-owner','card','Card',1,0,'now','foil')`).run();
  const owner = await client("event-owner"), partner = await client("event-partner");
  const root = "event-binders";
  const chicago = root + "/2027-03", auckland = root + "/2027-01";
  await (await client())(root, "GET", undefined, 401);
  await owner(chicago, "PUT", { entries: [] }, 404);
  await db.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE city='Chicago'").run();
  const pilot = await owner<{ events: TradeEventSummary[] }>(root);
  assert.deepEqual(pilot.events.map(event => event.city), ["Chicago"]);
  await owner(auckland, "PUT", { entries: [] }, 404);
  await db.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE city='Auckland'").run();
  const catalog = await owner<{ events: TradeEventSummary[] }>(root);
  assert.deepEqual(catalog.events.map(event => event.city), ["Auckland", "Chicago"]);
  const { id: listingId } = await owner<{ id: string }>("binder/items", "POST",
    { cardUuid: "card", cardName: "Card", kind: "available", finish: "foil", quantity: 1 }, 201);
  const chicagoVisit = crypto.randomUUID();
  const interaction = "trade/chicago-interaction";
  await (await client())(interaction, "POST", { chicagoVisit, stage: "visit" });
  await owner(interaction, "POST", { chicagoVisit, stage: "start" });
  const draft = { chicagoVisit, entries: [{ listingId, quantity: 1 }] };
  const read = async (path: string) => (await owner<{ binder: OwnerEventBinder }>(path)).binder;
  await Promise.all([owner(chicago, "PUT", draft), owner(chicago, "PUT", draft)]);
  await owner(auckland, "PUT", draft);
  assert.equal(await db.prepare("SELECT count(created) FROM chicago_funnel").first("count(created)"), 1);
  const first = await read(chicago);
  assert.equal(first.visibility, "private");
  await partner(chicago, "GET", undefined, 404);
  await partner(chicago, "PUT", draft, 400);
  await partner(chicago, "DELETE");
  await owner(chicago, "PUT", { ...draft, title: "Sh1t", visibility: "public" }, 400);
  await owner(chicago, "PUT", { ...draft, title: "  My cards  ", visibility: "public" });
  const published = await read(chicago);
  assert.equal(published.id, first.id);
  assert.equal(published.title, "My cards");
  assert.equal(published.visibility, "public");

  assert.equal(await db.prepare("SELECT count(*) n FROM chicago_funnel WHERE started IS NOT NULL AND published IS NOT NULL").first("n"), 1);
  const visitor = await client();
  await visitor("export", "GET", undefined, 401);
  await owner("binder/items/" + listingId, "PUT", {
    kind: "wanted", cardUuid: "replacement", cardName: "Replacement", quantity: 1,
  }, 409);
  assert.deepEqual(await read(chicago), published);
  const index = "trade/events", directory = index + "/ascent-chicago-2027";
  const direct = directory + "/binders/" + first.id;
  const counts = async (get: typeof partner) => (await get<{ events: PublicTradeEvent[] }>(index)).events.map(event => event.binderCount);
  assert.deepEqual(await counts(visitor), [0, 1]);
  const dayPath = directory + "?day=1";
  const closed = await owner<EventDirectory>(dayPath);
  assert.equal(closed.event.verifiedOmnidexId, null);
  assert.equal(closed.event.dayActive, false);
  assert.equal(closed.dayBinder, undefined);
  const now = Date.now();
  await db.prepare("UPDATE trade_event_catalog SET verified_omnidex_id=12345, starts_at=?, ends_at=? WHERE id='2027-03'")
    .bind(new Date(now - 60000).toISOString(), new Date(now + 3600000).toISOString()).run();
  await assert.rejects(db.prepare("UPDATE trade_event_catalog SET verified_omnidex_id=12345 WHERE id='2027-01'").run());
  await assert.rejects(db.prepare("UPDATE trade_event_catalog SET verified_omnidex_id=0 WHERE id='2027-01'").run());
  const mapped = (await visitor<{ events: PublicTradeEvent[] }>(index)).events;
  assert.deepEqual(mapped.map(e => [e.verifiedOmnidexId, e.dayActive]), [[null, false], [12345, true]]);
  const day = await owner<EventDirectory>(dayPath);
  assert.deepEqual(day.dayBinder?.items.map(item => [item.cardName, item.quantity]), [["Card", 1]]);
  assert.doesNotMatch(JSON.stringify(day.dayBinder), /listingId|reservedQuantity|user_id|private/i);
  assert.equal((await visitor<EventDirectory>(dayPath)).dayBinder, undefined);
  assert.equal((await partner<EventDirectory>(dayPath)).dayBinder, undefined);
  assert.equal((await owner<EventDirectory>(index + "/ascent-auckland-2027?day=1")).dayBinder, undefined);
  await db.prepare("UPDATE trade_event_catalog SET starts_at=?, ends_at=? WHERE id='2027-03'")
    .bind(new Date(now - 120000).toISOString(), new Date(now - 60000).toISOString()).run();
  assert.equal((await owner<EventDirectory>(dayPath)).dayBinder, undefined);
  await visitor(index + "/ascent-auckland-2027/binders/" + first.id, "GET", undefined, 404);
  await visitor(index + "/ascent-auckland-2027/binders/" + (await read(auckland)).id, "GET", undefined, 404);
  await owner("binder/items", "POST", { cardUuid: "secret", cardName: "Private Want", kind: "wanted", quantity: 2 }, 201);
  const detail = await visitor<EventDirectory>(direct);
  assert.equal(detail.traders[0].items[0].quantity, 1);
  assert.doesNotMatch(JSON.stringify(detail), /Private Want|reservedQuantity|ownedQuantity|@test|user_id|profileSlug|listingId|Auckland/);
  assert.equal((await visitor<EventDirectory>(directory + "?q=private")).total, 0);
  assert.equal((await visitor<EventDirectory>(directory + "?kind=wanted")).total, 0);
  assert.equal((await visitor<EventDirectory>(directory + "?q=CARD&kind=available")).total, 1);
  assert.equal((await visitor<EventDirectory>(directory + "?q=event-owner")).total, 1);
  // An earlier private sibling consumes the same foil pool. Only the
  // selected listing may appear, even when both copies become available.
  await db.prepare(`INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,finish,updated_at)
    VALUES('!private-sibling','event-owner','available','card','Hidden foil',1,'foil','now')`).run();
  assert.equal((await visitor<EventDirectory>(directory + "?q=card")).total, 0);
  await db.prepare("UPDATE collection_entries SET owned_quantity=2 WHERE user_id='event-owner' AND card_uuid='card'").run();
  const shared = await visitor<EventDirectory>(direct);
  assert.deepEqual(shared.traders[0].items, detail.traders[0].items);
  assert.equal((await visitor<EventDirectory>(directory + "?q=hidden")).total, 0);
  // Both selected rows carry the same inventory. Count it once before
  // subtracting a loan so the second listing cannot reuse the loaned copy.
  await db.prepare(`INSERT INTO event_binder_entries(user_id,binder_id,listing_id,quantity)
    VALUES('event-owner',?,'!private-sibling',1)`).bind(first.id).run();
  assert.equal((await visitor<EventDirectory>(direct)).traders[0].available, 2);
  await db.prepare(`INSERT INTO collection_card_tracking(user_id,card_uuid,card_name,loans_json,updated_at)
    VALUES('event-owner','card','Card','[{"quantity":1,"borrower":"Private borrower"}]','now')`).run();
  assert.equal((await visitor<EventDirectory>(direct)).traders[0].available, 1);
  await db.prepare("DELETE FROM collection_card_tracking WHERE user_id='event-owner' AND card_uuid='card'").run();
  await db.prepare("DELETE FROM binder_items WHERE id='!private-sibling'").run();
  await db.prepare("UPDATE collection_entries SET owned_quantity=1 WHERE user_id='event-owner' AND card_uuid='card'").run();
  // A private loan consumes capacity without exposing its details in directory results.
  await db.prepare(`INSERT INTO collection_card_tracking(user_id,card_uuid,card_name,loans_json,updated_at)
    VALUES('event-owner','card','Card',?,'now')`).bind(JSON.stringify([{ quantity: 1, borrower: "Private borrower" }])).run();
  assert.equal((await visitor<EventDirectory>(directory + "?q=card")).total, 0);
  const loaned = await visitor<EventDirectory>(direct);
  assert.deepEqual(loaned.traders[0].items, []);
  assert.doesNotMatch(JSON.stringify(loaned), /Private borrower/);
  await db.prepare("DELETE FROM collection_card_tracking WHERE user_id='event-owner' AND card_uuid='card'").run();
  assert.equal((await visitor<EventDirectory>(directory + "?q=card")).total, 1);
  // The unselected printing cannot supply a listed foil or appear in search.
  await db.prepare("UPDATE binder_items SET edition_uuid='print' WHERE id=?").bind(listingId).run();
  await db.prepare(`INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,owned_quantity,finish,updated_at)
    VALUES('event-owner','card','Card','print',1,'nonfoil','now')`).run();
  assert.equal((await visitor<EventDirectory>(directory + "?q=card")).total, 0);
  await db.prepare("UPDATE collection_printing_entries SET finish='foil' WHERE user_id='event-owner' AND edition_uuid='print'").run();
  const printed = (await visitor<EventDirectory>(direct)).traders[0].items[0];
  assert.deepEqual([printed.editionUuid, printed.finish, printed.quantity], ["print", "foil", 1]);
  await db.prepare("UPDATE binder_items SET edition_uuid=NULL WHERE id=?").bind(listingId).run();
  await db.prepare("DELETE FROM collection_printing_entries WHERE user_id='event-owner' AND edition_uuid='print'").run();
  for (const [a,b] of [["event-owner","event-partner"], ["event-partner","event-owner"]]) {
    await db.prepare("INSERT INTO user_blocks(blocker_user_id,blocked_user_id,created_at) VALUES(?,?,'now')").bind(a,b).run();
    assert.deepEqual(await counts(partner), [0, 0]);
    await partner(direct, "GET", undefined, 404);
    const hidden = await partner<EventDirectory>(directory + "?q=card");
    assert.equal(hidden.event.binderCount, 0);
    assert.deepEqual(hidden.traders, []);
    await db.prepare("DELETE FROM user_blocks WHERE blocker_user_id=? AND blocked_user_id=?").bind(a,b).run();
  }
  await db.prepare("UPDATE users SET profile_discoverable=0 WHERE id='event-owner'").run();
  await visitor(direct, "GET", undefined, 404);
  assert.deepEqual(await counts(visitor), [0, 0]);
  await db.prepare("UPDATE users SET profile_discoverable=1 WHERE id='event-owner'").run();
  await db.prepare("UPDATE trade_event_catalog SET publication_state='archived' WHERE city='Chicago'").run();
  await visitor(direct, "GET", undefined, 404);
  await visitor(directory, "GET", undefined, 404);
  await read(chicago);
  await owner(chicago, "PUT", draft, 404);
  await db.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE city='Chicago'").run();

  async function checkBoth(expected: number) {
    for (const path of [chicago, auckland]) {
      const binder = await read(path);
      assert.deepEqual(binder.entries, draft.entries);
      assert.deepEqual(binder.items.map(item => [item.finish, item.quantity]), expected ? [["foil", expected]] : []);
    }
  }
  await checkBoth(1);
  await partner("binder/settings", "PUT", { public: true, tradeMethod: "either" });
  const { id } = await owner<{ id: string }>("trades", "POST", {
    recipientProfileSlug: "event-partner", lines: [{ binderItemId: listingId, quantity: 1 }],
  }, 201);
  await checkBoth(1);
  await partner("trades/" + id, "PATCH", { status: "accepted" });
  await checkBoth(0);
  assert.deepEqual((await visitor<EventDirectory>(direct)).traders[0].items, []);
  assert.equal((await visitor<EventDirectory>(directory + "?q=card")).total, 0);
  // Export the saved cap even though the accepted offer temporarily hides the only copy.
  const reservedExport = await owner<{ eventBinders: OwnerEventBinder[] }>("export");
  assert.deepEqual(reservedExport.eventBinders.map(b => [b.eventId, b.visibility, b.entries]), [
    ["2027-01", "private", draft.entries], ["2027-03", "public", draft.entries],
  ]);
  assert.equal(reservedExport.eventBinders[1].title, published.title);
  await owner(chicago, "PUT", draft, 409);
  await owner(chicago, "PATCH", { visibility: "private" });
  await visitor(direct, "GET", undefined, 404);
  assert.deepEqual(await counts(visitor), [0, 0]);
  await owner("trades/" + id, "PATCH", { status: "cancelled" });
  await checkBoth(1);
  await owner(auckland, "PATCH", { visibility: "archived" });
  assert.equal((await read(auckland)).visibility, "archived");
  env.EVENT_BINDERS_ENABLED = "false";
  await visitor(index, "GET", undefined, 404);
  await owner(chicago, "GET", undefined, 404);
  await owner(chicago, "DELETE", undefined, 404);
  await owner("binder");
  env.EVENT_BINDERS_ENABLED = "true";
  await owner(chicago, "DELETE");
  await owner(chicago, "GET", undefined, 404);
  assert.equal((await read(auckland)).items.length, 1);
  await owner("binder/items/" + listingId, "DELETE");
  assert.deepEqual((await read(auckland)).entries, []);
  await owner("binder/items/" + listingId, "DELETE", undefined, 404);
  assert.equal((await owner<{ trades: { status: string }[] }>("trades")).trades[0].status, "cancelled");
  // Two pages of public traders, each with a wanted card. Exclude a private binder
  // from results without counting it or disturbing the stable ordering across page reads.
  const seed = (start: number, length: number) => db.batch(Array.from({ length }, (_, offset) => {
    const index = start + offset;
    const key = "trader-" + String(index).padStart(2, "0");
    return [
      db.prepare(`INSERT INTO users(id,google_subject,email,display_name,profile_slug,profile_discoverable,created_at,updated_at)
        VALUES(?,?,?,?,?,1,'now','now')`).bind(key, key, key + "@test", key, key),
      db.prepare(`INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at)
        VALUES(?,?,'wanted','card','Shared want',3,'now')`).bind(key, key),
      db.prepare(`INSERT INTO event_binders(id,user_id,event_id,visibility,updated_at)
        VALUES(?,?,'2027-03',?,'now')`).bind(key, key, index === 3 ? "private" : "public"),
      db.prepare("INSERT INTO event_binder_entries VALUES(?,?,?,2)").bind(key, key, key),
    ];
  }).flat());
  await seed(0, 14);
  for (const filter of ["", "&kind=wanted&q=shared"]) {
    const pages = await Promise.all([1, 2].map(n => visitor<EventDirectory>(directory + "?page=" + n + filter)));
    assert.deepEqual(pages.map(data => data.traders.length), [12, 1]);
    assert.equal(pages[0].total, 13);
    const ids = pages.flatMap(data => data.traders.map(trader => trader.id));
    assert.equal(new Set(ids).size, 13);
    assert.ok(!ids.includes("trader-03"));
    assert.deepEqual(ids, [...ids].sort());
  }
  await visitor(directory + "?page=-1", "GET", undefined, 400);
  await visitor(directory + "?kind=private", "GET", undefined, 400);
  const matches = directory + "?matches=1";
  const add = async (get: typeof owner, cardUuid: string, kind: string, quantity = 1) => ({
    listingId: (await get<{ id: string }>("binder/items", "POST",
      { cardUuid, cardName: cardUuid, kind, quantity, finish: "foil" }, 201)).id, quantity,
  });
  await db.prepare(`INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at,finish)
    VALUES('event-partner','b','B',1,0,'now','foil')`).run();
  await db.prepare("UPDATE collection_entries SET owned_quantity=2 WHERE user_id='event-owner'").run();
  const a = await add(owner, "card", "available", 2);
  const b = await add(partner, "b", "available");
  const alice = { visibility: "public", entries: [a, await add(owner, "b", "wanted")] };
  const ben = { visibility: "public", entries: [b, await add(partner, "card", "wanted")] };
  await owner(chicago, "PUT", alice);
  await partner(auckland, "PUT", ben);
  assert.ok(!(await owner<EventDirectory>(matches)).traders.some(t => t.displayName === "event-partner"));
  await partner(chicago, "PUT", ben);
  assert.equal((await visitor<EventDirectory>(matches)).matching, undefined);
  for (const get of [owner, partner]) {
    const result = await get<EventDirectory>(matches);
    const first = result.traders[0];
    assert.deepEqual([first.match!.give[0].quantity, first.match!.receive[0].quantity], [1,1]);
    assert.ok(result.traders.every(t => t.id !== result.matching!.binderId));
  }
  for (let i = 14; i < 214; i += 20) await seed(i, 20);
  // Expanded preference fields must survive packing. An incompatible want
  // must disappear before pagination, even on a page we do not materialize.
  await db.prepare(`UPDATE binder_items SET finish='nonfoil', condition='NM', language='JP',
    accepts_alternatives=0, edition_uuid='other' WHERE id='trader-99'`).run();
  const restricted = (await visitor<EventDirectory>(directory + "/binders/trader-99")).traders[0].items[0];
  assert.deepEqual([restricted.finish, restricted.condition, restricted.language, restricted.acceptsAlternatives],
    ["nonfoil", "NM", "JP", false]);
  assert.equal((await owner<EventDirectory>(matches)).total, 213);
  await db.prepare(`UPDATE binder_items SET finish='unspecified', condition='Any', language='Any',
    accepts_alternatives=1, edition_uuid=NULL WHERE id='trader-99'`).run();
  for (const [condition, language] of [["Near mint", "Any"], ["Any", "Japanese"]]) {
    await db.prepare("UPDATE binder_items SET condition=?, language=? WHERE id='trader-99'").bind(condition, language).run();
    assert.equal((await owner<EventDirectory>(matches)).total, 213);
  }
  await db.prepare("UPDATE binder_items SET condition='Any', language='Any' WHERE id='trader-99'").run();
  let queries = 0;
  const inventoryOwners = new Set<string>();
  const counted = { ...env, ACCOUNT_DB: {
    prepare(sql: string) { queries++; return db.prepare(sql); },
    async batch(statements: D1PreparedStatement[]) {
      const result = await db.batch<{ user_id: string }>(statements);
      for (const row of result[3].results) inventoryOwners.add(row.user_id);
      return result;
    },
  } as D1Database };
  const large = await eventDirectory(counted, { id: "event-owner" } as AuthUser, "ascent-chicago-2027",
    undefined, new URLSearchParams("matches=1&page=2"));
  assert.equal(queries, 4);
  assert.equal(large.total, 214);
  assert.equal(large.traders.length, 12);
  assert.equal(large.page, 2);
  assert.ok(large.traders.every(t => t.match?.give[0].quantity === 2 && !t.match.receive.length));
  assert.doesNotMatch(JSON.stringify(large), /userId|user_id|reservedQuantity|ownedQuantity/);
  // Reverse the viewpoint. The other traders all want the same card as
  // the partner, so none of their inventories should reach the Worker.
  assert.equal(inventoryOwners.size, 215);
  inventoryOwners.clear();
  queries = 0;
  const sparse = await eventDirectory(counted, { id: "event-partner" } as AuthUser, "ascent-chicago-2027",
    undefined, new URLSearchParams("matches=1&page=17"));
  assert.equal(queries, 4);
  assert.equal(sparse.event.binderCount, 215);
  assert.deepEqual([sparse.page, sparse.total, sparse.traders[0].displayName], [1, 1, "event-owner"]);
  assert.deepEqual([...inventoryOwners].sort(), ["event-owner", "event-partner"]);
  assert.deepEqual([sparse.traders[0].match!.give[0].id, sparse.traders[0].match!.receive[0].id],
    [b.listingId, a.listingId]);
  const data = await owner<EventDirectory>(matches);
  const event = { slug: data.event.slug, senderBinder: data.matching!.binderId, recipientBinder: data.traders[0].id };
  const offer = { chicagoVisit: crypto.randomUUID(), event, lines: [{ binderItemId: b.listingId, quantity: 1 }] };
  await owner("trades", "POST", { event, lines: [{ binderItemId: a.listingId, quantity: 2 }] }, 409);
  await owner("trades", "POST", { ...offer, message: "Sh1t" }, 400);
  await owner("trade/chicago-interaction", "POST", { chicagoVisit: offer.chicagoVisit, stage: "visit" });
  const send = () => owner<{id:string}>("trades", "POST", offer, 201);
  const coordinated = await owner<{id:string}>("trades", "POST", {
    ...offer, event: { ...event, slug: event.slug.toUpperCase() },
  }, 201);
  const path = "trades/" + coordinated.id;
  const notePath = path + "/meeting-note";
  const write = { note: "  Table 17  ", previous: "", recipient_meeting_note: "forged" };
  const outsider = await client("trader-01");
  await visitor(notePath, "PUT", write, 401);
  await outsider(notePath, "PUT", write, 404);
  await owner("trades/" + id + "/meeting-note", "PUT", write, 404);
  for (const note of ["Sh1t", "x".repeat(241), 1, undefined]) await owner(notePath, "PUT", { note, previous: "" }, 400);
  const filtered = "trades?event=" + event.slug;
  const loadTrade = async (who: typeof owner) => (await who<{ trades: Trade[] }>(filtered)).trades[0];
  assert.deepEqual(await owner("trades?event=ascent-auckland-2027"), { trades: [] });
  assert.deepEqual(await outsider(filtered), { trades: [] });
  assert.deepEqual((await owner<{trades: Trade[]}>(filtered)).trades.map(t => t.id), [coordinated.id]);
  assert.ok((await owner<{trades: Trade[]}>("trades")).trades.some(t => t.id === id && !t.meetingNotes));
  await owner(notePath, "PUT", write);
  assert.deepEqual((await loadTrade(partner)).meetingNotes, { mine: "", partner: "Table 17", editable: true });
  const handoff = path + "/in-person";
  await owner(handoff, "PUT", { revision: 1 }, 409);
  await partner(path, "PUT", { lines: offer.lines });
  await owner(handoff, "PUT", { revision: 2 }, 409);
  await owner(path, "PATCH", { status: "accepted" });
  const acceptedTrade = await loadTrade(owner);
  assert.deepEqual(acceptedTrade.event, event);
  assert.equal(acceptedTrade.currentRevision.number, 2);
  assert.equal(acceptedTrade.status, "accepted");
  await Promise.all([owner(notePath, "PUT", { note: "Table 18", previous: "Table 17" }),
    partner(notePath, "PUT", { note: "After round 4", previous: "" })]);
  await partner(notePath, "PUT", { note: "After round 4", previous: "" });
  await owner(notePath, "PUT", write, 409);
  assert.deepEqual((await loadTrade(owner)).meetingNotes, { mine: "Table 18", partner: "After round 4", editable: true });
  assert.deepEqual((await loadTrade(partner)).meetingNotes, { mine: "After round 4", partner: "Table 18", editable: true });
  assert.equal((await loadTrade(partner)).updatedAt, acceptedTrade.updatedAt);
  assert.doesNotMatch(JSON.stringify(await visitor(directory)), /Table 18|After round 4|meetingNotes/);
  await db.prepare("INSERT INTO user_blocks(blocker_user_id,blocked_user_id,created_at) VALUES ('event-owner','event-partner','now')").run();
  assert.equal((await loadTrade(owner)).meetingNotes?.partner, undefined);
  assert.equal((await loadTrade(partner)).meetingNotes?.partner, undefined);
  await partner(notePath, "PUT", { note: "Outside", previous: "After round 4" }, 409);
  await db.prepare("DELETE FROM user_blocks WHERE blocker_user_id='event-owner'").run();
  await owner(notePath, "PUT", { note: "", previous: "Table 18" });
  assert.equal((await loadTrade(partner)).meetingNotes?.partner, "");
  await owner(notePath, "PUT", write);
  await visitor(handoff, "PUT", { revision: 2 }, 401);
  await outsider(handoff, "PUT", { revision: 2 }, 404);
  await owner(handoff, "PUT", {}, 400);
  await owner(handoff, "PUT", { revision: 1 }, 409);
  assert.deepEqual((await loadTrade(owner)).inPerson, { mine: false, partner: false });
  await owner(handoff, "PUT", { revision: 2, actor: "event-partner", partner: true });
  assert.deepEqual((await loadTrade(partner)).inPerson, { mine: false, partner: true });
  await owner(path, "PATCH", { status: "cancelled" });
  await partner(handoff, "PUT", { revision: 2 }, 409);
  assert.equal(await db.prepare("SELECT count(*) n FROM trade_card_reservations").first("n"), 0);
  await owner(notePath, "PUT", { note: "New note", previous: "Table 17" }, 409);
  const offers = await Promise.all([send(), send()]);
  assert.equal(await db.prepare("SELECT count(proposed) n FROM chicago_funnel").first("n"), 1);
  const responses = await Promise.all(offers.map(async offer => {
    let code = 0;
    await partner("trades/" + offer.id, "PATCH", { status: "accepted" }, value => { code = value; });
    return { id: offer.id, code };
  }));
  const [accepted, pending] = responses.sort((a, b) => a.code - b.code);
  assert.deepEqual([accepted.code, pending.code], [200, 409]);
  assert.equal(await db.prepare("SELECT SUM(quantity) FROM trade_card_reservations WHERE binder_item_id=?")
    .bind(b.listingId).first("SUM(quantity)"), 1);
  const formal = "trade-outcomes?tradeId=" + accepted.id;
  const snapshot = async () => Promise.all(["trades","trade_card_reservations","collection_entries","binder_items"]
    .map(async table => (await db.prepare("SELECT * FROM " + table).all()).results));
  // A reservation between review and submission must not implicitly increase a listing.
  await partner("binder/merge", "PUT", {
    requestId: crypto.randomUUID(), listingId: b.listingId, previous: 1, reserved: 0, public: true,
    item: { kind: "available", cardUuid: "b", cardName: "B", quantity: 2, finish: "foil" },
  }, 409);
  const before = await snapshot();
  await (await client("trader-01"))(formal, "PUT", { outcome: "completed" }, 404);
  await partner(formal, "PUT", { outcome: "partial" });
  const theirs = await partner(formal);
  assert.deepEqual(await owner(formal), { outcomes: [] });
  await owner(formal, "PUT", { outcome: "completed" });
  await owner(formal, "PUT", { outcome: "unknown" }, 400);
  const revised = await owner<{ outcomes: {outcome:string}[] }>(formal, "PUT", { outcome: "none" });
  assert.deepEqual(revised.outcomes.map(o => o.outcome), ["none"]);
  assert.deepEqual(await partner(formal), theirs);
  const meeting = "trade-outcomes?slug=" + event.slug + "&binderId=" + event.recipientBinder;
  const record = { reference: "meeting:" + crypto.randomUUID(), outcome: "completed" };
  await partner(meeting, "PUT", record, 404);
  await owner(meeting, "PUT", record);
  await owner(meeting, "PUT", { ...record, outcome: "cancelled" });
  await owner(meeting, "PUT", { ...record, reference: "meeting:" + crypto.randomUUID() });
  assert.equal((await owner<{ outcomes: unknown[] }>(meeting)).outcomes.length, 2);
  assert.deepEqual(await snapshot(), before);
  await partner("trades/" + pending.id, "PATCH", { status: "accepted" }, 409);
  await owner("trades", "POST", offer, 409);
  assert.deepEqual((await partner<EventDirectory>(matches)).traders[0].match!.give, []);
  env.EVENT_BINDERS_ENABLED = "false";
  await visitor(direct, "GET", undefined, 404);
  await owner("trades", "POST", offer, 409);
  await owner(notePath, "PUT", write, 404);
  assert.doesNotMatch(JSON.stringify(await owner(filtered)), /Table 17|After round 4/);
  // Account portability remains available when public event access is switched off.
  const exported = await owner<{
    eventBinders: { id: string; visibility: string; entries: typeof draft.entries }[];
    privateTradeOutcomes: { reference: string; outcome: string; tradeId: string | null; binderId: string | null }[];
  }>("export");
  assert.deepEqual(exported.eventBinders.map(e => [e.visibility, e.entries.length]), [["archived", 0], ["public", 2]]);
  assert.equal(exported.eventBinders[1].id, event.senderBinder);
  assert.deepEqual(exported.privateTradeOutcomes.map(o => o.outcome).sort(), ["cancelled", "completed", "none"]);
  assert.equal(exported.privateTradeOutcomes.find(o => o.reference === record.reference)?.binderId, event.recipientBinder);
  assert.equal(exported.privateTradeOutcomes.find(o => o.tradeId === accepted.id)?.outcome, "none");
  const partnerExport = await partner<typeof exported>("export");
  assert.match(JSON.stringify(exported), /Table 17/);
  assert.doesNotMatch(JSON.stringify(exported), /After round 4/);
  assert.match(JSON.stringify(partnerExport), /After round 4/);
  assert.doesNotMatch(JSON.stringify(partnerExport), /Table 17/);
  assert.deepEqual(partnerExport.privateTradeOutcomes.map(o => o.outcome), ["partial"]);
  assert.ok(partnerExport.eventBinders.every(e => e.id !== event.senderBinder));
  await partner("trades/" + accepted.id, "PATCH", { status: "cancelled" });
  await partner("trades/" + pending.id, "PATCH", { status: "accepted" }, 409);
  env.EVENT_BINDERS_ENABLED = "true";
  assert.equal((await owner<EventDirectory>(matches)).traders[0].match!.receive.length, 1);
  await partner(chicago, "PUT", { ...ben, visibility: "private" });
  await owner("trades", "POST", offer, 409);
  await partner("trades/" + pending.id, "PATCH", { status: "accepted" }, 409);
  await owner(meeting, "GET", undefined, 404);
  assert.doesNotMatch(JSON.stringify(await owner(filtered)), /After round 4/);
  const merge = "binder/merge";
  const row = { requestId: crypto.randomUUID(), previous: 0, listingId: null, public: false,
    item: { kind: "wanted", cardUuid: "unique", cardName: "Unique", quantity: 1, finish: "foil" },
    event: { id: event.senderBinder, visibility: "public", previous: 0 } };
  await owner(merge, "PUT", { ...row, event: { ...row.event, id: event.recipientBinder } }, 409);
  const saved = () => db.prepare("SELECT id,quantity FROM binder_items WHERE card_uuid='unique'").all<{id:string;quantity:number}>();
  assert.equal((await saved()).results.length, 0);
  await Promise.all([owner(merge, "PUT", row), owner(merge, "PUT", row)]);
  assert.equal((await saved()).results.length, 1);
  await owner(merge, "PUT", { ...row, requestId: crypto.randomUUID() }, 409);
  const increase = { ...row, requestId: crypto.randomUUID(), listingId: (await saved()).results[0].id, previous: 1,
    event: { ...row.event, previous: 1 }, item: { ...row.item, quantity: 2 } };
  await owner(merge, "PUT", { ...increase, public: true }, 409);
  await owner(merge, "PUT", increase);
  await owner(merge, "PUT", { ...increase, item: { ...increase.item, quantity: 3 } }, 409);
  await owner(merge, "PUT", row);
  assert.equal((await saved()).results[0].quantity, 2);
  assert.equal((await read(chicago)).entries.find(e => e.listingId === increase.listingId)?.quantity, 2);
  // Owner-only priorities survive ordinary edits and export, without changing any public projection.
  const want = "binder/items/" + increase.listingId;
  await partner(want, "PATCH", { priority: "low" }, 404);
  await owner("binder/items/" + a.listingId, "PATCH", { priority: "high" }, 404);
  await owner(want, "PATCH", { priority: "urgent" }, 400);
  const eventView = await visitor(directory + "/binders/" + event.senderBinder);
  await owner(want, "PATCH", { priority: "high" });
  await owner(want, "PATCH", { priority: "high" });
  assert.deepEqual(await visitor(directory + "/binders/" + event.senderBinder), eventView);
  const ownerView = await owner<{ priorities: Record<string, string> }>("binder");
  assert.equal(ownerView.priorities[increase.listingId], "high");
  await owner(want, "PUT", { ...increase.item, quantity: 3 });
  assert.equal((await owner<{ binder: typeof ownerView }>("export")).binder.priorities[increase.listingId], "high");
  await owner("binder/settings", "PUT", { public: true, tradeMethod: "either" });
  assert.doesNotMatch(JSON.stringify(await visitor("binders/event-owner")), /priorit/i);
  assert.doesNotMatch(JSON.stringify(await partner("binder/matches")), /priorit/i);

  const originalFetch = globalThis.fetch;
  env.ASSET_BASE_URL = "https://catalog.example.test";
  globalThis.fetch = async (input, init) => input instanceof URL && input.origin === env.ASSET_BASE_URL
    ? Response.json({ one: ["need", "Needed"], two: ["extra", "Extra"] }) : originalFetch(input, init);
  try {
    await db.prepare(`INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,owned_quantity,proxy_quantity,updated_at)
      VALUES('event-owner','need','Needed','one',1,2,'now')`).run();
    const exact = await owner<{ id: string }>("binder/items", "POST", {
      kind: "wanted", cardUuid: "need", cardName: "Needed", quantity: 1, language: "Japanese", finish: "foil",
    }, 201);
    const beforeImport = await read(chicago);
    const path = "binder/deck-wants";
    const need = { cardUuid: "need", required: 4, owned: 1, wanted: 1, quantity: 2 };
    const extra = { cardUuid: "extra", required: 1, owned: 0, wanted: 0, quantity: 1 };
    const request = { requestId: crypto.randomUUID(), public: true, lines: [extra, need] };
    const savedWants = async () => (await db.prepare(`SELECT id,card_uuid,quantity,language,finish FROM binder_items
      WHERE user_id='event-owner' AND card_uuid IN ('need','extra') ORDER BY card_uuid, quantity`).all()).results;
    const original = await savedWants();
    await owner(path, "PUT", { ...request, lines: [need, need] }, 400);
    await owner(path, "PUT", { ...request, public: false }, 409);
    await owner(path, "PUT", { ...request, lines: [extra, { ...need, owned: 0 }] }, 409);
    assert.deepEqual(await savedWants(), original);
    await Promise.all([owner(path, "PUT", request), owner(path, "PUT", request)]);
    await owner(path, "PUT", request);
    await owner(path, "PUT", { ...request, lines: [extra] }, 409);
    await owner(path, "PUT", { ...request, requestId: crypto.randomUUID() }, 409);
    const saved = await savedWants();
    assert.deepEqual(saved.map(x => [x.card_uuid, x.quantity]), [["extra", 1], ["need", 1], ["need", 2]]);
    assert.equal(saved[1].id, exact.id);
    assert.deepEqual(saved[1], original[0]);
    assert.deepEqual([saved[2].language, saved[2].finish], ["Any", "unspecified"]);
    await owner(path, "PUT", { ...request, requestId: crypto.randomUUID(), lines: [{ ...extra, required: 2, wanted: 1 }] });
    assert.deepEqual((await savedWants())[0], { ...saved[0], quantity: 2 });
    assert.deepEqual(await read(chicago), beforeImport);
  } finally { globalThis.fetch = originalFetch; }
  // Countered two-way handoff. A retry by either actor must never transfer a second copy.
  const ownerWant = alice.entries[1].listingId, partnerWant = ben.entries[1].listingId;
  await db.prepare("UPDATE binder_items SET quantity=3, wishlist_priority='high' WHERE id=?").bind(partnerWant).run();
  await db.prepare("UPDATE binder_items SET condition='Near mint', language='Japanese' WHERE id IN (?,?)")
    .bind(ownerWant, b.listingId).run();
  await partner(chicago, "PUT", { ...ben, entries: [b, { listingId: partnerWant, quantity: 3 }] });
  const both = [a,b].map(item => ({ binderItemId: item.listingId, quantity: 1 }));
  const exchange = await owner<{ id: string }>("trades", "POST", { event, lines: both }, 201);
  const exchangePath = "trades/" + exchange.id;
  const confirm = (who: typeof owner) => who<{ completed: boolean }>(exchangePath + "/in-person", "PUT", { revision: 2 });
  await partner(exchangePath, "PUT", { lines: both });
  await owner(exchangePath, "PATCH", { status: "accepted" });
  const exchangeFor = async (who: typeof owner, resource = filtered) =>
    (await who<{ trades: Trade[] }>(resource)).trades.find(t => t.id === exchange.id)!;
  const copies = async () => (await db.prepare(`SELECT user_id,card_uuid,owned_quantity FROM collection_entries
    WHERE user_id IN ('event-owner','event-partner') AND card_uuid IN ('card','b') AND finish='foil'
    ORDER BY user_id,card_uuid`).all()).results.map(r => [r.user_id, r.card_uuid, r.owned_quantity]);
  const transactions = () => db.prepare("SELECT count(*) n FROM collection_transactions WHERE source=?")
    .bind("Completed trade " + exchange.id.slice(0, 8)).first("n");
  const originalCopies = await copies();
  const wants = async () => (await db.prepare("SELECT id,quantity FROM binder_items WHERE kind='wanted' AND user_id IN ('event-owner','event-partner') ORDER BY id").all()).results;
  const originalWants = await wants();
  const received = (await exchangeFor(owner)).currentRevision.lines.find(line => line.binderItemId === b.listingId)!;
  assert.deepEqual([received.condition, received.language], ["Near mint", "Japanese"]);
  assert.ok((await Promise.all([confirm(partner), confirm(partner)])).every(result => !result.completed));
  assert.equal((await exchangeFor(owner)).status, "accepted");
  assert.deepEqual((await exchangeFor(owner)).inPerson, { mine: false, partner: true });
  assert.deepEqual((await exchangeFor(partner, "export")).inPerson, { mine: true, partner: false });
  assert.doesNotMatch(JSON.stringify(await visitor(directory)), /inPerson|in_person_confirmed/);
  assert.equal(await transactions(), 0);
  assert.deepEqual(await copies(), originalCopies);
  assert.deepEqual(await wants(), originalWants);
  assert.equal(await db.prepare("SELECT sum(quantity) n FROM trade_card_reservations").first("n"), 2);
  await owner(exchangePath, "PATCH", { status: "sent" }, 409);
  await owner(exchangePath, "PATCH", { status: "completed" }, 400);
  env.EVENT_BINDERS_ENABLED = "false";
  await Promise.all([confirm(owner), confirm(owner), confirm(partner)]);
  assert.equal((await confirm(owner)).completed, true);
  env.EVENT_BINDERS_ENABLED = "true";
  for (const who of [owner, partner]) {
    const done = await exchangeFor(who);
    assert.deepEqual(done.event, event);
    assert.equal(done.status, "completed");
    assert.deepEqual(done.inPerson, { mine: true, partner: true });
  }
  assert.deepEqual(await copies(), [["event-owner","b",1], ["event-owner","card",1], ["event-partner","b",0], ["event-partner","card",1]]);
  assert.equal(await transactions(), 2);
  assert.equal(await db.prepare("SELECT count(*) n FROM trade_card_reservations").first("n"), 0);
  assert.equal(await db.prepare("SELECT quantity FROM binder_items WHERE id=?").bind(a.listingId).first("quantity"), 1);
  assert.equal(await db.prepare("SELECT quantity FROM binder_items WHERE id=?").bind(b.listingId).first("quantity"), null);
  assert.deepEqual(await wants(), originalWants.filter(w => w.id !== ownerWant)
    .map(w => w.id === partnerWant ? { ...w, quantity: 2 } : w));
  assert.equal(await db.prepare("SELECT count(*) n FROM event_binder_entries WHERE listing_id=?").bind(ownerWant).first("n"), 0);
  const cap = async (path: string) => (await partner<{ binder: OwnerEventBinder }>(path)).binder.entries
    .find(entry => entry.listingId === partnerWant)?.quantity;
  assert.deepEqual([await cap(chicago), await cap(auckland)], [2, 1]);
  assert.equal((await partner<typeof ownerView>("binder")).priorities[partnerWant], "high");
  assert.equal(await db.prepare("SELECT count(*) n FROM trade_events WHERE trade_id=? AND event_type='in_person_confirmed'").bind(exchange.id).first("n"), 2);
  assert.equal(await db.prepare("SELECT count(*) n FROM trade_events WHERE trade_id=? AND event_type='completed'").bind(exchange.id).first("n"), 1);
  // General shipping uses the server-side listing snapshot, never attributes supplied by a proposer.
  const strict = await partner<{ id: string }>("binder/items", "POST", {
    cardUuid: "card", cardName: "card", kind: "wanted", quantity: 1, finish: "foil", language: "Japanese",
  }, 201);
  const shipped = await owner<{ id: string }>("trades", "POST", {
    recipientProfileSlug: "event-partner", lines: [{ binderItemId: a.listingId, quantity: 1, language: "Japanese" }],
  }, 201);
  const ship = "trades/" + shipped.id;
  const general = (await partner<{ trades: Trade[] }>("trades")).trades.find(t => t.id === shipped.id)!;
  assert.equal(general.currentRevision.lines[0].language, "Any");
  await partner(ship, "PATCH", { status: "accepted" });
  await owner(ship, "PATCH", { status: "sent" });
  await partner(ship, "PATCH", { status: "sent" });
  const priorWants = await wants();
  await partner(ship, "PATCH", { status: "received" });
  await partner(ship, "PATCH", { status: "received" });
  assert.deepEqual(await wants(), priorWants);
  await Promise.all([owner(ship, "PATCH", { status: "received" }), owner(ship, "PATCH", { status: "received" })]);
  await partner(ship, "PATCH", { status: "received" });
  assert.deepEqual(await wants(), priorWants.map(w => w.id === partnerWant ? { ...w, quantity: 1 } : w));
  assert.equal((await wants()).find(w => w.id === strict.id)?.quantity, 1);
  assert.deepEqual([await cap(chicago), await cap(auckland)], [1, 1]);
  console.log("Event binders: Chicago and Auckland shared one foil, 1 -> 0 -> 1 on acceptance and cancellation.");
}
