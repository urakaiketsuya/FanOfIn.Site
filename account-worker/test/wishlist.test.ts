import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { AuthUser } from "../src/auth";
import { serviceHealth } from "../src/health";
import { myBinder, updateBinderItem } from "../src/trading";
import { setWishlistPriority } from "../src/wishlist";
import { databaseFixture } from "./helpers/database";

test("priority migration preserves existing listings, guards health and follows owner deletion", async t => {
  const { db, env } = databaseFixture("0048");
  t.after(() => db.close());
  db.exec(`INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at) VALUES('u','u','u@test','U','now','now');
    INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at)
    VALUES('entry','u','wanted','a','Card A',2,'then')`);
  assert.equal((await serviceHealth(env)).schema.ready, false);
  db.exec(readFileSync(new URL("../migrations/0049_wishlist_priority.sql", import.meta.url), "utf8"));
  assert.equal((await serviceHealth(env)).schema.ready, false);
  db.exec(readFileSync(new URL("../migrations/0050_event_coordination.sql", import.meta.url), "utf8"));
  assert.equal((await serviceHealth(env)).schema.ready, true);
  const owner = { id: "u" } as AuthUser;
  const read = () => myBinder(env, owner);
  assert.deepEqual((await read()).priorities, { entry: "normal" });
  await setWishlistPriority(env, owner, "entry", { priority: "low" });
  const { items, priorities } = await read();
  assert.equal(priorities.entry, "low");
  assert.equal(items[0].quantity, 2);
  assert.equal(items[0].updatedAt, "then");
  assert.throws(() => db.exec("UPDATE binder_items SET wishlist_priority='unknown'"), /CHECK/);
  await updateBinderItem(env, owner, "entry", { ...items[0], cardUuid: "b", cardName: "Card B" });
  assert.equal((await read()).priorities.entry, "normal");
  db.exec("DELETE FROM users WHERE id='u'");
  assert.equal(db.prepare("SELECT id FROM binder_items").get(), undefined);
});
