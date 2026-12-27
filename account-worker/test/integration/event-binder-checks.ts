import assert from "node:assert/strict";
import type { OwnerEventBinder, TradeEventSummary } from "@gatcg/shared";
import { createSessionForUser, type Env } from "../../src/auth";
import worker from "../../src/index";

export async function eventBinderChecks(base: Env) {
  const origin = "http://localhost:5173";
  const env = { ...base, ALLOWED_ORIGINS: origin, EVENT_BINDERS_ENABLED: "true",
    WRITE_RATE_LIMITER: { limit: async () => ({ success: true }) } } as Env;
  const db = env.ACCOUNT_DB;
  async function client(id?: string) {
    const cookie = id ? (await createSessionForUser(env, id)).cookie.split(";")[0] : "";
    return async function request<T = unknown>(path: string, method = "GET", data?: unknown, status = 200) {
      const response = await worker.fetch(new Request("http://localhost:8788/v1/me/" + path, {
        method, headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      }), env);
      const text = await response.text();
      assert.equal(response.status, status, method + " " + path + ": " + text);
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
  await db.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE city IN ('Chicago','Auckland')").run();
  const catalog = await owner<{ events: TradeEventSummary[] }>(root);
  assert.deepEqual(catalog.events.map(event => event.city), ["Auckland", "Chicago"]);
  const { id: listingId } = await owner<{ id: string }>("binder/items", "POST",
    { cardUuid: "card", cardName: "Card", kind: "available", finish: "foil", quantity: 1 }, 201);
  const draft = { entries: [{ listingId, quantity: 1 }] };
  const read = async (path: string) => (await owner<{ binder: OwnerEventBinder }>(path)).binder;
  await Promise.all([owner(chicago, "PUT", draft), owner(chicago, "PUT", draft)]);
  await owner(auckland, "PUT", draft);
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
  await owner(chicago, "PUT", draft, 409);
  await owner(chicago, "PATCH", { visibility: "private" });
  await owner("trades/" + id, "PATCH", { status: "cancelled" });
  await checkBoth(1);
  await owner(auckland, "PATCH", { visibility: "archived" });
  assert.equal((await read(auckland)).visibility, "archived");
  env.EVENT_BINDERS_ENABLED = "false";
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
  console.log("Event binders: Chicago and Auckland shared one foil, 1 -> 0 -> 1 on acceptance and cancellation.");
}
