import { sparseLayout } from "./staging/sparse.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { chicagoFixture } from "./integration/chicago-fixture.mjs";
import { seedMixed, cleanupMixed } from "./staging/mixed.mjs";

test("mixed fixture adds eight small selections over large printing inventories and restores Chicago", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const dir = new URL("../migrations/",import.meta.url);
    for (const file of readdirSync(dir).filter(x=>x.endsWith(".sql")).sort()) {
      db.exec(readFileSync(new URL(file,dir),"utf8"));
    }
    db.exec(chicagoFixture().join(";"));
    const counts = () => ["users","event_binders","event_binder_entries","binder_items",
      "collection_printing_entries","collection_card_tracking"].map(t=>db.prepare("SELECT count(*) n FROM "+t).get()?.n);
    const before = counts();
    db.exec(seedMixed.join(";"));
    assert.deepEqual(counts(),[209,209,16144,24112,8000,8]);
    assert.equal(db.prepare("SELECT count(*) n FROM event_binder_entries e JOIN binder_items b ON b.id=e.listing_id WHERE b.card_uuid LIKE 'private-%'").get()?.n,0);
    const snapshot = () => db.prepare("SELECT * FROM event_binder_entries ORDER BY binder_id,listing_id").all();
    const original = snapshot();
    const layout = sparseLayout(44);
    db.exec(layout.seed.join(";"));
    assert.deepEqual({...db.prepare(layout.check).get()},layout.after);
    assert.equal(db.prepare("SELECT count(*) n FROM event_binder_entries WHERE listing_id LIKE '%private%'").get()?.n,0);
    db.exec(layout.restore.join(";"));
    assert.deepEqual({...db.prepare(layout.check).get()},layout.before);
    assert.deepEqual(snapshot(),original);
    db.exec(cleanupMixed.join(";"));
    assert.deepEqual(counts(),before);
  } finally {
    db.close();
  }
});

test("aborted D1 batches mark earlier lookup counters as partial", async () => {
  const { meter } = await import("./staging/meter");
  const db = {
    prepare: () => ({
      all: async () => ({ results:[{id:"one"}], meta:{rows_read:3, rows_written:0, duration:1.25} }),
    }),
    batch: async () => { throw new Error("conflict"); },
  } as unknown as D1Database;
  const measured = meter(db);
  const statement = measured.database.prepare("SELECT id FROM trades");
  assert.equal(await statement.first("id"),"one");
  assert.equal(measured.headers()["X-Staging-Partial"],"false");
  await assert.rejects(measured.database.batch([statement]),/conflict/);
  const counters = measured.headers();
  assert.equal(counters["X-Staging-Partial"],"true");
  assert.equal(counters["X-Staging-Rows-Read"],"3");
  assert.equal(counters["X-Staging-SQL-Ms"],"1.25");
});
