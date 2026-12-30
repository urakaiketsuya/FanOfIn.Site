import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { chicagoFixture } from "./integration/chicago-fixture.mjs";
import { layoutChange, layoutQuery, validLayout } from "./staging/dense.mjs";

test("dense Chicago fixture gives all eight viewers 193 partners and exactly restores inventory", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE trade_event_catalog(id,publication_state);
      CREATE TABLE users(id,google_subject,email,display_name,profile_slug,profile_discoverable,created_at,updated_at);
      CREATE TABLE event_binders(id,user_id,event_id,visibility,updated_at);
      CREATE TABLE binder_items(id PRIMARY KEY,user_id,kind,card_uuid,card_name,quantity,updated_at);
      CREATE TABLE collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at,
        finish DEFAULT 'unspecified', PRIMARY KEY(user_id,card_uuid,finish));
      CREATE TABLE event_binder_entries(user_id,binder_id,listing_id,quantity);
      CREATE TABLE trades(id);`);
    db.exec(chicagoFixture().join(";"));
    const snapshot = () => ["binder_items", "collection_entries", "event_binder_entries"]
      .map(table => db.prepare("SELECT * FROM " + table + " ORDER BY rowid").all());
    const original = snapshot();
    const verify = (dense: boolean) => assert.deepEqual({ ...db.prepare(layoutQuery(dense)).get() }, validLayout);
    verify(false);
    db.exec(layoutChange(true));
    verify(true);
    const pairs = db.prepare(`SELECT user_id, count(*) n FROM binder_items
      WHERE card_uuid='card-0' AND kind='available' GROUP BY user_id ORDER BY user_id`).all();
    assert.deepEqual(pairs.map(p => p.user_id), Array.from({ length: 8 }, (_, n) => "p" + n));
    assert.equal(db.prepare("SELECT count(*) n FROM binder_items WHERE card_uuid='card-0' AND kind='wanted'").get()?.n,193);
    db.exec(layoutChange(false));
    verify(false);
    assert.deepEqual(snapshot(), original);
  } finally {
    db.close();
  }
});
