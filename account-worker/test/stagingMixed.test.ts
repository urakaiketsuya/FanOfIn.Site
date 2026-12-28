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
    db.exec(cleanupMixed.join(";"));
    assert.deepEqual(counts(),before);
  } finally {
    db.close();
  }
});
