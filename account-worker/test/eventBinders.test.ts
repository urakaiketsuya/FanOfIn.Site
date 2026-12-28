import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test, { type TestContext } from "node:test";

const migration = (file: string) => readFileSync(new URL(`../migrations/${file}.sql`, import.meta.url), "utf8");
const schema = migration("0045_event_binders");

function fixture(t: TestContext) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY)");
  db.exec(migration("0020_comments_and_binder"));
  db.exec(`
    INSERT INTO users(id) VALUES ('a'), ('b');
    INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at) VALUES
      ('offer','a','available','c','Card',1,'now'),
      ('want','a','wanted','d','Other',3,'now'),
      ('foreign','b','available','c','Card',1,'now');
  `);
  db.exec(schema);
  return db;
}

test("0045 seeds ten draft events without enrolling existing traders or replacing confirmed dates", t => {
  const db = fixture(t);
  const count = (table: string) => db.prepare(`SELECT count(*) n FROM ${table}`).get()!.n;
  assert.equal(count("binder_items"), 3);
  assert.equal(count("event_binders"), 0);
  assert.equal(count("event_binder_entries"), 0);
  assert.equal(count("trade_event_catalog"), 10);
  assert.equal(db.prepare(`SELECT count(*) n FROM trade_event_catalog WHERE publication_state='draft'
    AND starts_at IS NULL AND ends_at IS NULL AND timezone IS NULL`).get()!.n, 10);
  assert.deepEqual(db.prepare("SELECT region FROM trade_event_catalog WHERE slug LIKE 'nationals-%' ORDER BY region")
    .all().map(row => row.region), ["EU", "NA", "OCE", "SEA"]);
  db.exec(`UPDATE trade_event_catalog SET publication_state='published', name='Old', starts_at='2027-03-01T12:00:00Z'
    WHERE slug='ascent-chicago-2027'`);
  db.exec(schema.slice(schema.indexOf("INSERT INTO trade_event_catalog")));
  assert.equal(count("trade_event_catalog"), 10);
  const event = db.prepare("SELECT * FROM trade_event_catalog WHERE slug='ascent-chicago-2027'").get()!;
  assert.equal(event.name, "Ascent Chicago");
  assert.equal(event.month, 3);
  assert.equal(event.publication_state, "published");
  assert.equal(event.starts_at, "2027-03-01T12:00:00Z");
  assert.throws(() => db.exec("UPDATE trade_event_catalog SET slug='ASCENT-CHICAGO-2027' WHERE city='Auckland'"), /UNIQUE/);
});

test("one private binder per owner and event, with owner-bound available and wanted entries", t => {
  const db = fixture(t);
  db.exec(`INSERT INTO event_binders(id,user_id,event_id,updated_at) VALUES
    ('chi','a','2027-03','now'), ('akl','a','2027-01','now'), ('other','b','2027-03','now')`);
  assert.equal(db.prepare("SELECT count(*) n FROM event_binders WHERE visibility='private'").get()!.n, 3);
  assert.throws(() => db.exec("INSERT INTO event_binders VALUES ('dup','a','2027-03',NULL,'private','now')"), /UNIQUE/);
  const add = db.prepare("INSERT INTO event_binder_entries VALUES (?,?,?,?)");
  for (const quantity of [0, -1, 1.5, 1000]) assert.throws(() => add.run("a", "chi", "offer", quantity));
  assert.throws(() => add.run("a", "chi", "foreign", 1), /FOREIGN KEY/);
  assert.throws(() => add.run("b", "chi", "foreign", 1), /FOREIGN KEY/);
  add.run("a", "chi", "offer", 1);
  add.run("a", "akl", "offer", 1);
  add.run("a", "chi", "want", 2);
  assert.throws(() => add.run("a", "chi", "want", 1), /UNIQUE/);
  assert.throws(() => db.exec("UPDATE event_binder_entries SET listing_id='foreign' WHERE listing_id='want'"), /FOREIGN KEY/);
  assert.equal(db.prepare("SELECT quantity FROM binder_items WHERE id='offer'").get()!.quantity, 1);
  db.exec("DELETE FROM binder_items WHERE id='offer'");
  assert.deepEqual(db.prepare("SELECT listing_id FROM event_binder_entries").all().map(row => row.listing_id), ["want"]);
  db.exec("DELETE FROM event_binders WHERE id='chi'");
  assert.equal(db.prepare("SELECT count(*) n FROM event_binder_entries").get()!.n, 0);
  assert.ok(db.prepare("SELECT id FROM binder_items WHERE id='want'").get());
});

test("a failed entry rolls back the binder and its first entry, allowing a clean retry", t => {
  const db = fixture(t);
  const create = (listing: string) => {
    db.exec("BEGIN");
    try {
      db.exec(`INSERT INTO event_binders(id,user_id,event_id,updated_at) VALUES ('chi','a','2027-03','now');
        INSERT INTO event_binder_entries VALUES ('a','chi','offer',1)`);
      db.prepare("INSERT INTO event_binder_entries VALUES ('a','chi',?,1)").run(listing);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  assert.throws(() => create("foreign"), /FOREIGN KEY/);
  assert.equal(db.prepare("SELECT count(*) n FROM event_binders").get()!.n, 0);
  assert.equal(db.prepare("SELECT count(*) n FROM event_binder_entries").get()!.n, 0);
  create("want");
  assert.equal(db.prepare("SELECT count(*) n FROM event_binder_entries").get()!.n, 2);
});
