import type { BinderItem } from "@gatcg/shared";
import { getEventBinder, saveEventBinder, hideEventBinder } from "../src/eventBinders";
import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { myBinder, publicBinder, saveBinderSettings, counterTrade, confirmInPerson, updateTradeStatus, createBinderItem, updateBinderItem } from "../src/trading";
import type { Env, AuthUser } from "../src/auth";

function fixture(printing = false, copies = 4, binderCount = 2, finish = "unspecified") {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE user_decks(id TEXT PRIMARY KEY,owner_user_id TEXT);");
  for (const file of ["0008_collection.sql", "0019_collection_printings.sql", "0020_comments_and_binder.sql", "0022_collection_tracking.sql", "0023_card_locations.sql", "0024_trade_allocations.sql", "0025_collection_update_receipts.sql", "0034_collection_finishes.sql"]) {
    db.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  }
  let beforeBatch: (() => void) | undefined;
  const prepare = (sql: string) => {
    let args: (string | number | null)[] = [];
    return {
      bind(...values: typeof args) { args = values; return this; },
      async first() { return db.prepare(sql).get(...args) ?? null; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      run() {
        const statement = db.prepare(sql);
        return statement.columns().length
          ? { results: statement.all(...args), meta: { changes: 0 } }
          : { results: [], meta: statement.run(...args) };
      },
    };
  };
  const env = { ACCOUNT_DB: { prepare, async batch(statements: ReturnType<typeof prepare>[]) {
    const hook = beforeBatch; beforeBatch = undefined; hook?.();
    db.exec("BEGIN");
    try { const results = statements.map(statement => statement.run()); db.exec("COMMIT"); return results; }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  } } } as unknown as Env;
  db.exec("INSERT INTO users(id) VALUES('a'),('b'); INSERT INTO trades(id,sender_user_id,recipient_user_id,status,created_at,updated_at) VALUES('t','a','b','both_sent','now','now');");
  const table = printing ? "collection_printing_entries" : "collection_entries";
  if (printing) db.prepare("INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,owned_quantity,proxy_quantity,updated_at) VALUES('a','card','Card','edition',?,2,'now')").run(copies);
  else db.prepare("INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at) VALUES('a','card','Card',?,2,'now')").run(copies);
  db.prepare(`UPDATE ${table} SET finish=?`).run(finish);
  const lines = Array.from({ length: binderCount }, (_, index) => ({ direction: "sender_gives", binderItemId: `item${index}`, cardUuid: "card", cardName: "Card", editionUuid: printing ? "edition" : null, setPrefix: null, collectorNumber: null, quantity: 1, ...(finish !== "unspecified" ? { finish } : {}) }));
  for (const line of lines) db.prepare("INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,edition_uuid,quantity,updated_at,finish) VALUES(?,'a','available','card','Card',?,?,'now',?)").run(line.binderItemId, line.editionUuid, Math.floor(copies / binderCount), finish);
  db.prepare("INSERT INTO trade_revisions VALUES('t',1,'a','',?,'now')").run(JSON.stringify(lines));
  return { db, env, table, beforeBatch(hook: () => void) { beforeBatch = hook; },
    confirm: (id: string) => confirmInPerson(env, { id } as AuthUser, "t", { revision: 1 }),
    receipts: () => db.prepare("SELECT actor_user_id FROM trade_events WHERE event_type='in_person_confirmed' ORDER BY actor_user_id").all().map(row => row.actor_user_id),
    receive: (id: string) => updateTradeStatus(env, { id } as AuthUser, "t", "received"),
    quantities: () => db.prepare(`SELECT owned_quantity FROM ${table} ORDER BY user_id`).all().map(row => row.owned_quantity),
    count: (tableName: string) => Number(db.prepare(`SELECT count(*) n FROM ${tableName}`).get()!.n),
  };
}

for (const printing of [false, true]) test(`completion aggregates duplicate ${printing ? "printing" : "canonical"} lines`, async () => {
  const f = fixture(printing);
  try {
    await f.receive("a"); await f.receive("b");
    assert.deepEqual(f.quantities(), [2, 2]);
    assert.equal(f.count("collection_transactions"), 2);
    for (const row of f.db.prepare("SELECT changes_json FROM collection_transactions").all()) assert.equal(JSON.parse(String(row.changes_json)).length, 1);
    assert.equal(f.db.prepare(`SELECT proxy_quantity FROM ${f.table} WHERE user_id='a'`).get()!.proxy_quantity, 2);
  } finally { f.db.close(); }
});

test("event rollout preserves a legacy trade and applies old-client receipts once", async () => {
  const f = fixture(false, 4, 1);
  try {
    const snapshot = () => ["binder_items", "trade_revisions", "collection_entries", "trade_card_reservations"]
      .map(table => f.db.prepare("SELECT * FROM " + table).all());
    const before = snapshot();
    for (const name of ["0045_event_binders", "0046_trade_event_context", "0047_binder_shortcuts", "0050_event_coordination"]) {
      f.db.exec(readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8"));
    }
    assert.deepEqual(snapshot(), before);
    assert.equal(f.db.prepare("SELECT event_context FROM trades WHERE id='t'").get()!.event_context, null);
    assert.equal(f.count("event_binders"), 0);
    assert.throws(() => f.db.exec("UPDATE trades SET sender_meeting_note='general'"), /CHECK/);
    assert.equal(f.db.prepare("SELECT sender_meeting_note FROM trades WHERE id='t'").get()!.sender_meeting_note, null);
    await f.receive("a");
    await f.receive("b");
    await f.receive("b");
    assert.deepEqual(f.quantities(), [3, 1]);
    assert.equal(f.count("collection_transactions"), 2);
    assert.equal(f.count("private_trade_outcomes"), 0);
  } finally { f.db.close(); }
});

for (const printing of [false, true]) test(`in-person ${printing ? "printing" : "canonical"} exchange requires distinct participants and preserves finish and proxies`, async () => {
  const f = fixture(printing, 4, 2, "foil");
  try {
    f.db.exec("UPDATE trades SET status='accepted'");
    await Promise.all([f.confirm("a"), f.confirm("a")]);
    assert.deepEqual(f.receipts(), ["a"]);
    assert.deepEqual(f.quantities(), [4]);
    assert.equal(f.count("collection_transactions"), 0);
    assert.equal(f.count("trade_card_reservations"), 2);
    assert.equal(f.db.prepare("SELECT sum(quantity) n FROM binder_items").get()!.n, 4);
    await assert.rejects(f.receive("b"), /not available/);
    await assert.rejects(updateTradeStatus(f.env, { id: "b" } as AuthUser, "t", "sent"), /Trade changed/);
    await Promise.all([f.confirm("b"), f.confirm("b"), f.confirm("a")]);
    await f.confirm("b");
    assert.deepEqual(f.receipts(), ["a", "b"]);
    assert.deepEqual(f.quantities(), [2, 2]);
    assert.equal(f.count("trade_card_reservations"), 0);
    assert.equal(f.count("collection_transactions"), 2);
    assert.equal(f.db.prepare("SELECT sum(quantity) n FROM binder_items").get()!.n, 2);
    assert.equal(f.db.prepare(`SELECT proxy_quantity FROM ${f.table} WHERE user_id='a'`).get()!.proxy_quantity, 2);
    assert.equal(f.db.prepare(`SELECT finish FROM ${f.table} WHERE user_id='b'`).get()!.finish, "foil");
    assert.equal(f.db.prepare("SELECT count(*) n FROM trade_events WHERE event_type='completed'").get()!.n, 1);
    assert.equal(f.db.prepare("SELECT sender_received + recipient_received n FROM trades").get()!.n, 0);
  } finally { f.db.close(); }
});

test("simultaneous first confirmations finish once even when all listings are exhausted", async () => {
  const f = fixture(false, 2, 2);
  try {
    f.db.exec("UPDATE trades SET status='accepted'");
    await Promise.all([f.confirm("b"), f.confirm("a"), f.confirm("b"), f.confirm("a")]);
    assert.deepEqual(f.receipts(), ["a", "b"]);
    assert.deepEqual(f.quantities(), [0, 2]);
    assert.equal(f.count("binder_items"), 0);
    assert.equal(f.count("collection_transactions"), 2);
  } finally { f.db.close(); }
});

test("a shipment cannot be completed using in-person confirmations", async () => {
  const f = fixture();
  try {
    f.db.exec("UPDATE trades SET status='accepted'");
    await updateTradeStatus(f.env, { id: "b" } as AuthUser, "t", "sent");
    await assert.rejects(f.confirm("a"), /no longer/);
    await updateTradeStatus(f.env, { id: "a" } as AuthUser, "t", "sent");
    await f.receive("a");
    await assert.rejects(f.confirm("b"), /no longer/);
    assert.deepEqual(f.quantities(), [4]);
    await f.receive("b");
    await assert.rejects(f.confirm("b"), /no longer/);
    assert.deepEqual(f.receipts(), []);
    assert.deepEqual(f.quantities(), [2, 2]);
  } finally { f.db.close(); }
});

for (const status of ["cancelled", "disputed"]) test(`${status} wins a race against the second handoff confirmation`, async () => {
  const f = fixture();
  try {
    f.db.exec("UPDATE trades SET status='accepted'");
    f.db.exec("INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at) VALUES('wish','b','wanted','card','Card',1,'old')");
    await f.confirm("b");
    // Interleave after participant validation but before the inventory claim.
    f.beforeBatch(() => f.beforeBatch(() => f.db.prepare("UPDATE trades SET status=?").run(status)));
    await assert.rejects(f.confirm("a"), /inventory changed/);
    await assert.rejects(f.confirm("a"), /no longer/);
    assert.deepEqual(f.receipts(), ["b"]);
    assert.equal(f.count("trade_card_reservations"), status === "disputed" ? 2 : 0);
    assert.equal(f.db.prepare("SELECT quantity FROM binder_items WHERE id='wish'").get()!.quantity, 1);
    assert.deepEqual(f.quantities(), [4]);
    assert.equal(f.count("collection_transactions"), 0);
  } finally { f.db.close(); }
});

test("inventory conflicts and late failures roll back the second confirmation and both accounts", async () => {
  const f = fixture();
  try {
    f.db.exec("UPDATE trades SET status='accepted'");
    await f.confirm("a");
    f.beforeBatch(() => f.beforeBatch(() => f.db.exec("UPDATE collection_entries SET owned_quantity=5 WHERE user_id='a'")));
    await assert.rejects(f.confirm("b"), /inventory changed/);
    assert.deepEqual(f.receipts(), ["a"]);
    f.db.exec(`CREATE TRIGGER fail_last BEFORE INSERT ON trade_events WHEN NEW.event_type='in_person_confirmed'
      BEGIN SELECT RAISE(ABORT, 'failed confirmation'); END;`);
    await assert.rejects(f.confirm("b"), /failed confirmation/);
    assert.deepEqual(f.receipts(), ["a"]);
    assert.equal(f.count("trade_events"), 1);
    assert.equal(f.count("collection_transactions"), 0);
    assert.equal(f.count("trade_card_reservations"), 2);
    assert.deepEqual(f.quantities(), [5]);
    assert.equal(f.db.prepare("SELECT sum(quantity) n FROM binder_items").get()!.n, 4);
    f.db.exec("DROP TRIGGER fail_last");
    await f.confirm("b");
    assert.deepEqual(f.quantities(), [3, 2]);
    assert.deepEqual(f.receipts(), ["a", "b"]);
  } finally { f.db.close(); }
});

test("simultaneous receipts and retries apply completion exactly once", async () => {
  const f = fixture(false, 4, 1);
  try {
    await Promise.all([f.receive("a"), f.receive("b")]);
    await Promise.all([f.receive("a"), f.receive("b")]);
    assert.deepEqual(f.quantities(), [3, 1]);
    assert.equal(f.db.prepare("SELECT quantity FROM binder_items").get()!.quantity, 3);
    assert.equal(f.db.prepare("SELECT count(*) n FROM trade_events WHERE event_type='completed'").get()!.n, 1);
    assert.equal(f.count("collection_transactions"), 2);
  } finally { f.db.close(); }
});

test("concurrent inventory edit prevents all completion side effects and can be retried", async () => {
  const f = fixture();
  try {
    await f.receive("a");
    f.beforeBatch(() => f.db.exec("UPDATE collection_entries SET owned_quantity=5 WHERE user_id='a'"));
    await assert.rejects(f.receive("b"), /inventory changed/);
    assert.deepEqual(f.quantities(), [5]);
    assert.equal(f.count("collection_transactions"), 0);
    assert.equal(f.db.prepare("SELECT status FROM trades").get()!.status, "both_sent");
    await f.receive("b");
    assert.deepEqual(f.quantities(), [3, 2]);
  } finally { f.db.close(); }
});

test("a failure during completion rolls back the claim and all inventory writes", async () => {
  const f = fixture();
  try {
    await f.receive("a");
    f.db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON collection_transactions BEGIN SELECT RAISE(ABORT, 'test failure'); END;");
    await assert.rejects(f.receive("b"), /test failure/);
    assert.deepEqual(f.quantities(), [4]);
    assert.equal(f.db.prepare("SELECT status FROM trades").get()!.status, "both_sent");
    assert.equal(f.db.prepare("SELECT count(*) n FROM trade_events WHERE event_type='completed'").get()!.n, 0);
    f.db.exec("DROP TRIGGER fail_audit"); await f.receive("b");
    assert.deepEqual(f.quantities(), [2, 2]);
  } finally { f.db.close(); }
});

test("simultaneous receipts can exhaust binder and collection without a retry error", async () => {
  const f = fixture(false, 2, 2);
  try {
    await Promise.all([f.receive("a"), f.receive("b")]);
    assert.deepEqual(f.quantities(), [0, 2]);
    assert.equal(f.count("binder_items"), 0);
    assert.equal(f.count("collection_transactions"), 2);
  } finally { f.db.close(); }
});


test("acceptance reserves copies against loans, assignments, and collection reductions", async()=>{
 const f=fixture(false,4,1); f.db.exec("UPDATE trades SET status='sent'; INSERT INTO user_decks VALUES('deck','a');");
 await updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','accepted');
 assert.throws(()=>f.db.exec(`INSERT INTO collection_card_tracking(user_id,card_uuid,card_name,might_own,loans_json,assignments_json,revision,updated_at) VALUES('a','card','Card',0,'[]','[{"deckId":"deck","quantity":4}]',1,'now')`),/reserve/);
 assert.throws(()=>f.db.exec("UPDATE collection_entries SET owned_quantity=0 WHERE user_id='a'"),/reserve/);
 assert.throws(()=>f.db.exec("UPDATE binder_items SET card_uuid='other'"),/Reserved/);
 assert.throws(()=>f.db.exec("DELETE FROM binder_items"),/reserves/);
});
test("a loan created between availability read and acceptance prevents the reservation atomically",async()=>{
 const f=fixture(false,4,1);f.db.exec("UPDATE trades SET status='sent'");
 f.beforeBatch(()=>f.db.exec(`INSERT INTO collection_card_tracking(user_id,card_uuid,card_name,might_own,loans_json,assignments_json,revision,updated_at) VALUES('a','card','Card',0,'[{"id":"loan","borrower":"Sam","quantity":4,"lentAt":"2026-09-01"}]','[]',1,'now')`));
 await assert.rejects(updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','accepted'),/assigned, lent/);
 assert.equal(f.db.prepare("SELECT status FROM trades WHERE id='t'").get()!.status,'sent');
 assert.equal(f.db.prepare("SELECT COUNT(*) n FROM trade_card_reservations").get()!.n,0);
});
test("disputes retain reservations and cancelled trades release them",async()=>{
 const f=fixture(false,4,1); f.db.exec("UPDATE trades SET status='sent'");
 await updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','accepted');
 await updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','disputed');
 assert.equal(f.db.prepare("SELECT SUM(quantity) n FROM trade_card_reservations").get()!.n,1);
 const g=fixture(false,4,1);g.db.exec("UPDATE trades SET status='sent'");
 await updateTradeStatus(g.env,{id:'b'} as AuthUser,'t','accepted');
 await updateTradeStatus(g.env,{id:'b'} as AuthUser,'t','cancelled');
 assert.equal(g.db.prepare("SELECT COUNT(*) n FROM trade_card_reservations").get()!.n,0);
});


test("counteroffer cannot release a concurrently accepted reservation", async () => {
  const f = fixture(false, 4, 1);
  try {
    f.db.exec("UPDATE trades SET status='sent' WHERE id='t'");
    f.beforeBatch(() => f.db.exec("UPDATE trades SET status='accepted' WHERE id='t'"));
    await assert.rejects(counterTrade(f.env, { id: "b" } as AuthUser, "t", {
      lines: [{ direction: "sender_gives", binderItemId: "item0", quantity: 1 }],
    }), /Trade changed/);
    assert.equal(f.db.prepare("SELECT status FROM trades").get()!.status, "accepted");
    assert.equal(f.count("trade_revisions"), 1);
    assert.equal(f.count("trade_events"), 0);
  } finally { f.db.close(); }
});

for (const printing of [false,true]) test(`foil trade completion preserves nonfoil ${printing?'printing':'canonical'} copies`,async()=>{
 const f=fixture(printing,4,1,'foil');try {
 if(printing)f.db.exec("INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,owned_quantity,updated_at,finish) VALUES('a','card','Card','edition',7,'now','nonfoil')");
 else f.db.exec("INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,updated_at,finish) VALUES('a','card','Card',7,'now','nonfoil')");
 await f.receive('a');await f.receive('b');await f.receive('b');
 assert.equal(f.db.prepare(`SELECT owned_quantity FROM ${f.table} WHERE user_id='a' AND finish='foil'`).get()!.owned_quantity,3);
 assert.equal(f.db.prepare(`SELECT owned_quantity FROM ${f.table} WHERE user_id='a' AND finish='nonfoil'`).get()!.owned_quantity,7);
 assert.equal(f.db.prepare(`SELECT owned_quantity FROM ${f.table} WHERE user_id='b' AND finish='foil'`).get()!.owned_quantity,1);
 assert.equal(JSON.parse(String(f.db.prepare("SELECT changes_json FROM collection_transactions WHERE user_id='b'").get()!.changes_json))[0].finish,'foil');
 }finally{f.db.close();}
});

test('accepted foil reservations cannot change finish or consume nonfoil copies',async()=>{
 const f=fixture(false,2,1,'foil');try{
 f.db.exec("UPDATE trades SET status='sent'; INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,updated_at,finish) VALUES('a','card','Card',9,'now','nonfoil')");
 await updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','accepted');
 assert.throws(()=>f.db.exec("UPDATE binder_items SET finish='nonfoil'"),/Reserved/);
 assert.throws(()=>f.db.exec("UPDATE collection_entries SET owned_quantity=0 WHERE finish='foil'"),/reserve/);
 f.db.exec("UPDATE collection_entries SET owned_quantity=0 WHERE finish='nonfoil'");
 assert.equal(f.db.prepare('SELECT finish FROM trade_card_reservations').get()!.finish,'foil');
 }finally{f.db.close();}
});

test('changing finish after an offer requires a new offer before acceptance',async()=>{
 const f=fixture(false,2,1,'foil');try{
 f.db.exec("UPDATE trades SET status='sent'; INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,updated_at,finish) VALUES('a','card','Card',2,'now','nonfoil'); UPDATE binder_items SET finish='nonfoil'");
 await assert.rejects(updateTradeStatus(f.env,{id:'b'} as AuthUser,'t','accepted'),/changed/);
 assert.equal(f.db.prepare('SELECT status FROM trades').get()!.status,'sent');
 }finally{f.db.close();}
});

test('binder mutations persist finish and enforce the exact owned finish pool',async()=>{
 const f=fixture(false,4,1,'foil');try{
    migrateEventBinders(f.db);
 f.db.exec("UPDATE trades SET status='cancelled'; DELETE FROM binder_items");
 const item={kind:'available',cardUuid:'card',cardName:'Card',editionUuid:null,quantity:2,finish:'foil'};
 const created=await createBinderItem(f.env,{id:'a'} as AuthUser,item);
 assert.equal(f.db.prepare('SELECT finish FROM binder_items WHERE id=?').get(created.id)!.finish,'foil');
 await assert.rejects(createBinderItem(f.env,{id:'a'} as AuthUser,{...item,finish:'nonfoil'}),/collection quantity/);
 await assert.rejects(createBinderItem(f.env,{id:'a'} as AuthUser,{...item,quantity:3}),/collection quantity/);
 await assert.rejects(updateBinderItem(f.env,{id:'a'} as AuthUser,created.id,{...item,finish:'nonfoil'}),/collection quantity/);
 const wanted=await createBinderItem(f.env,{id:'a'} as AuthUser,{...item,kind:'wanted'});
 await updateBinderItem(f.env,{id:'a'} as AuthUser,wanted.id,{...item,kind:'wanted',finish:'nonfoil'});
 assert.equal(f.db.prepare('SELECT finish FROM binder_items WHERE id=?').get(wanted.id)!.finish,'nonfoil');
 await assert.rejects(createBinderItem(f.env,{id:'a'} as AuthUser,{...item,finish:'shiny'}),/finish/);
 }finally{f.db.close();}
});

test("accepting one of three listed copies leaves two available", async () => {
  const f = fixture(false, 3, 1);
  try {
    f.db.exec("UPDATE trades SET status='sent'");
    await updateTradeStatus(f.env, { id: "b" } as AuthUser, "t", "accepted");
    const { items } = await myBinder(f.env, { id: "a" } as AuthUser);
    assert.equal(items.length, 1);
    assert.equal(items[0].quantity, 3);
    assert.equal(items[0].reservedQuantity, 1);
    assert.equal(items[0].quantity - items[0].reservedQuantity, 2);
    assert.deepEqual(f.quantities(), [3]);
  } finally { f.db.close(); }
});

test("public preview requires both publication and profile discovery", async () => {
  const f = fixture(false, 3, 1);
  try {
    f.db.exec(`
      ALTER TABLE users ADD COLUMN profile_slug TEXT;
      ALTER TABLE users ADD COLUMN display_name TEXT;
      ALTER TABLE users ADD COLUMN profile_discoverable INTEGER DEFAULT 0;
      CREATE TABLE profile_aliases(slug TEXT PRIMARY KEY, user_id TEXT);
      UPDATE users SET profile_slug='alice', display_name='Alice' WHERE id='a';
    `);
    const owner = { id: "a" } as AuthUser;
    const settings = { public: true, tradeMethod: "local", notes: "Meet at the venue" };
    await saveBinderSettings(f.env, owner, settings);
    assert.equal(await publicBinder(f.env, "alice"), null);
    f.db.exec("UPDATE users SET profile_discoverable=1 WHERE id='a'");
    const published = await publicBinder(f.env, "alice");
    assert.ok(published);
    assert.equal(published.settings.notes, settings.notes);
    assert.equal(published.items.length, 1);
    assert.equal("ownedQuantity" in published.items[0], false);
    await saveBinderSettings(f.env, owner, { ...settings, public: false });
    assert.equal(await publicBinder(f.env, "alice"), null);
    assert.equal((await myBinder(f.env, owner)).items.length, 1);
  } finally { f.db.close(); }
});

test("a rejected quantity can be corrected and retried without changing ownership or reservations", async () => {
  const f = fixture(false, 3, 1);
  try {
    migrateEventBinders(f.db);
    const owner = { id: "a" } as AuthUser;
    const [listing] = (await myBinder(f.env, owner)).items;
    const save = (quantity: number) => updateBinderItem(f.env, owner, listing.id, { ...listing, quantity });
    await assert.rejects(save(4), /collection quantity/);
    assert.equal((await myBinder(f.env, owner)).items[0].quantity, 3);
    await save(2);
    await save(2);
    const { items } = await myBinder(f.env, owner);
    assert.deepEqual(items.map(item => [item.quantity, item.reservedQuantity]), [[2, 1]]);
    assert.deepEqual(f.quantities(), [3]);
  } finally { f.db.close(); }
});

function migrateEventBinders(db: DatabaseSync) {
  db.exec(readFileSync(new URL("../migrations/0045_event_binders.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0049_wishlist_priority.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0046_trade_event_context.sql", import.meta.url), "utf8"));
  db.exec(readFileSync(new URL("../migrations/0050_event_coordination.sql", import.meta.url), "utf8"));
}

test("mapping conflicts roll back scheduling changes and deleting either participant removes notes", async () => {
  const f = fixture();
  try {
    migrateEventBinders(f.db);
    const db = f.env.ACCOUNT_DB;
    const update = (id: string) => db.prepare("UPDATE trade_event_catalog SET verified_omnidex_id=123, publication_state='published' WHERE id=?").bind(id);
    await assert.rejects(db.batch([update("2027-03"), update("2027-01")]), /UNIQUE/);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM trade_event_catalog WHERE verified_omnidex_id IS NOT NULL OR publication_state='published'").get()!.n, 0);
    await db.batch([update("2027-03")]);
    await db.batch([update("2027-03")]);
    f.db.exec(`UPDATE trades SET event_context='{"slug":"ascent-chicago-2027"}', sender_meeting_note='Table 5', recipient_meeting_note='Noon';
      DELETE FROM users WHERE id='b'`);
    assert.equal(f.count("trades"), 0);
  } finally { f.db.close(); }
});

for (const method of ["shipping", "in person"]) test(`${method} reduces only matching received wants, once per actual copy`, async () => {
  const f = fixture(true, 4, 2, "foil");
  try {
    migrateEventBinders(f.db);
    f.db.exec(`UPDATE trade_revisions SET lines_json=json_set(lines_json,
      '$[0].language','Japanese','$[0].condition','Near mint',
      '$[1].language','English','$[1].condition','Lightly played');
      INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,edition_uuid,finish,condition,language,accepts_alternatives,updated_at) VALUES
      ('exact','b','wanted','card','Card',1,'edition','foil','Near mint','Japanese',0,'old'),
      ('alternative','b','wanted','card','Card',3,'alt','foil','Lightly played','English',1,'old'),
      ('printing','b','wanted','card','Card',1,'alt','foil','Near mint','Japanese',0,'old'),
      ('finish','b','wanted','card','Card',1,'edition','nonfoil','Near mint','Japanese',1,'old'),
      ('condition','b','wanted','card','Card',1,'edition','foil','Lightly played','Japanese',1,'old'),
      ('language','b','wanted','card','Card',1,'edition','foil','Near mint','English',1,'old'),
      ('broad','b','wanted','card','Card',1,NULL,'unspecified','Any','Any',1,'old'),
      ('giver','a','wanted','card','Card',1,NULL,'unspecified','Any','Any',1,'old');
      UPDATE binder_items SET wishlist_priority='high' WHERE id='alternative';
      UPDATE binder_items SET language='Chinese', condition='Damaged' WHERE kind='available'`);
    if (method === "in person") f.db.exec("UPDATE trades SET status='accepted'");
    const finish = method === "shipping" ? f.receive : f.confirm;
    const read = () => f.db.prepare("SELECT * FROM binder_items WHERE kind='wanted' ORDER BY id").all();
    const before = read();
    await finish("a");
    await finish("a");
    assert.deepEqual(read(), before);
    await Promise.all([finish("b"), finish("b")]);
    const after = read();
    assert.equal(after.find(row => row.id === "exact"), undefined);
    const partial = after.find(row => row.id === "alternative")!;
    assert.deepEqual({ ...partial, quantity: 3, updated_at: "old" }, { ...before.find(row => row.id === "alternative") });
    assert.equal(partial.quantity, 2);
    assert.deepEqual(after.filter(row => row.id !== "alternative"), before.filter(row => !["alternative", "exact"].includes(String(row.id))));
    await finish("a");
    await finish("b");
    assert.deepEqual(read(), after);
    assert.deepEqual(f.quantities(), [2,2]);
  } finally { f.db.close(); }
});

test("older revisions cannot infer missing attributes from the current listing", async () => {
  const f = fixture(false, 2, 1);
  try {
    migrateEventBinders(f.db);
    f.db.exec(`UPDATE binder_items SET language='English',condition='Near mint';
      INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,language,condition,updated_at) VALUES
      ('strict','b','wanted','card','Card',1,'English','Near mint','old'),
      ('any','b','wanted','card','Card',1,'Any','Any','old')`);
    await f.receive("b");
    await f.receive("a");
    assert.deepEqual(f.db.prepare("SELECT id FROM binder_items WHERE kind='wanted'").all().map(row => row.id), ["strict"]);
  } finally { f.db.close(); }
});

test("a concurrent wishlist change cancels the claim and retry recomputes compatibility", async () => {
  const f = fixture(false, 3, 1);
  try {
    migrateEventBinders(f.db);
    f.db.exec(`INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at)
      VALUES('wish','b','wanted','card','Card',3,'old')`);
    await f.receive("a");
    f.beforeBatch(() => f.db.exec("UPDATE binder_items SET language='Japanese' WHERE id='wish'"));
    await assert.rejects(f.receive("b"), /wishlist/);
    assert.deepEqual(f.quantities(), [3]);
    assert.equal(f.count("trade_card_reservations"), 1);
    assert.equal(f.count("collection_transactions"), 0);
    await f.receive("b");
    assert.deepEqual(f.quantities(), [2,1]);
    assert.equal(f.db.prepare("SELECT quantity FROM binder_items WHERE id='wish' AND language='Japanese'").get()!.quantity, 3);
  } finally { f.db.close(); }
});

test("a failed handoff rolls back wishlist deletion and linked event selections", async () => {
  const f = fixture(false, 2, 1);
  try {
    migrateEventBinders(f.db);
    f.db.exec(`UPDATE trades SET status='accepted';
      INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at) VALUES('wish','b','wanted','card','Card',1,'old');
      INSERT INTO event_binders(id,user_id,event_id,updated_at) VALUES('binder','b','2027-03','old');
      INSERT INTO event_binder_entries VALUES('b','binder','wish',1);
      CREATE TRIGGER fail_history BEFORE INSERT ON collection_transactions BEGIN SELECT RAISE(ABORT, 'failed history'); END;`);
    await f.confirm("b");
    await assert.rejects(f.confirm("a"), /failed history/);
    assert.equal(f.count("event_binder_entries"), 1);
    assert.equal(f.count("binder_items"), 2);
    assert.deepEqual(f.quantities(), [2]);
    assert.deepEqual(f.receipts(), ["b"]);
    f.db.exec("DROP TRIGGER fail_history");
    await f.confirm("a");
    assert.equal(f.count("event_binder_entries"), 0);
    assert.equal(f.count("binder_items"), 1);
  } finally { f.db.close(); }
});

test("changing condition or language on a new proposal requires a fresh revision", async () => {
  const f = fixture(false, 2, 1);
  try {
    f.db.exec(`UPDATE trades SET status='sent';
      UPDATE trade_revisions SET lines_json=json_set(lines_json,'$[0].condition','Near mint','$[0].language','Japanese')`);
    for (const [condition, language] of [["Near mint","Any"], ["Any","Japanese"]]) {
      f.db.prepare("UPDATE binder_items SET condition=?,language=?").run(condition, language);
      await assert.rejects(updateTradeStatus(f.env, {id:"b"} as AuthUser, "t", "accepted"), /changed/);
    }
    assert.equal(f.count("trade_card_reservations"), 0);
  } finally { f.db.close(); }
});

function eventFixture(copies: number) {
  const f = fixture(true, copies, 1, "foil");
  migrateEventBinders(f.db);
  f.db.exec("UPDATE trades SET status='sent'; UPDATE trade_event_catalog SET publication_state='published' WHERE city IN ('Chicago','Auckland')");
  const owner = { id: "a" } as AuthUser;
  const read = (id = "2027-03") => getEventBinder(f.env, owner, id);
  const save = (quantity: number, id = "2027-03") => saveEventBinder(f.env, owner, id, {
    title: "Event", visibility: "public", entries: [{ listingId: "item0", quantity }],
  });
  return { ...f, owner, read, save };
}

test("event caps apply after reservations, not before, and don't multiply inventory", async t => {
  const f = eventFixture(3);
  t.after(() => f.db.close());
  await f.save(1);
  await f.save(3, "2027-01");
  await updateTradeStatus(f.env, { id: "b" } as AuthUser, "t", "accepted");
  assert.equal((await f.read()).items[0].quantity, 1);
  assert.equal((await f.read("2027-01")).items[0].quantity, 2);
  assert.deepEqual(f.quantities(), [3]);
  await updateTradeStatus(f.env, f.owner, "t", "cancelled");
  assert.equal((await f.read("2027-01")).items[0].quantity, 3);
  f.db.exec("UPDATE binder_items SET quantity=1");
  assert.equal((await f.read("2027-01")).items[0].quantity, 1);
  assert.equal((await f.read("2027-01")).entries[0].quantity, 3);
});

test("a concurrent reservation rolls back event publication and selection replacement", async t => {
  const f = eventFixture(1);
  t.after(() => f.db.close());
  await saveEventBinder(f.env, f.owner, "2027-03", { entries: [], title: "Draft" });
  const original = await f.read();
  f.beforeBatch(() => f.db.exec("UPDATE trades SET status='accepted'"));
  await assert.rejects(f.save(1), /changed/);
  assert.deepEqual(await f.read(), original);
  await updateTradeStatus(f.env, f.owner, "t", "cancelled");
  await f.save(1);
  assert.equal((await f.read()).id, original.id);
  f.beforeBatch(() => f.db.exec("UPDATE trade_event_catalog SET publication_state='archived'"));
  await assert.rejects(f.save(1), /changed/);
  await assert.rejects(hideEventBinder(f.env, f.owner, "2027-03", { visibility: "private" }), /not found/);
  assert.equal((await f.read()).visibility, "public");
});

test("wanted entries need no inventory, and invalid updates cannot publish or erase them", async t => {
  const f = eventFixture(1);
  t.after(() => f.db.close());
  const { id: listingId } = await createBinderItem(f.env, f.owner, {
    kind: "wanted", cardUuid: "other", cardName: "Other", quantity: 4,
  });
  const entry = { listingId, quantity: 2 };
  const save = (value: unknown) => saveEventBinder(f.env, f.owner, "2027-01", value);
  await save({ entries: [entry] });
  const original = await f.read("2027-01");
  assert.equal(original.items[0].quantity, 2);
  assert.equal(original.items[0].kind, "wanted");
  for (const entries of [[entry, entry], [{ listingId, quantity: 1.5 }], [{ listingId, quantity: 0 }], [{ listingId, quantity: 5 }], []]) {
    await assert.rejects(save({ entries, visibility: "public" }));
  }
  await assert.rejects(save({ entries: [entry], title: "x".repeat(81) }));
  await assert.rejects(save({ entries: [entry], title: "Sh1t" }));
  assert.deepEqual(await f.read("2027-01"), original);
});

test("every published selection protects listing identity and preferences but permits quantity edits", async t => {
  const f = eventFixture(3);
  t.after(() => f.db.close());
  const item = { kind: "wanted", cardUuid: "card", cardName: "Card", quantity: 3 };
  const { id } = await createBinderItem(f.env, f.owner, item);
  const entries = [{ listingId: id, quantity: 2 }];
  for (const event of ["2027-01", "2027-03"]) {
    await saveEventBinder(f.env, f.owner, event, { visibility: "public", entries });
  }
  const edit = (changes: Partial<BinderItem>) =>
    updateBinderItem(f.env, f.owner, id, { ...item, ...changes });
  const original = await f.read();
  for (const change of [
    { cardUuid: "other" }, { cardName: "Other" }, { editionUuid: "edition" }, { setPrefix: "SET" },
    { collectorNumber: "5" }, { finish: "foil" }, { condition: "Near mint" }, { language: "Japanese" },
    { acceptsAlternatives: false },
  ] as const) {
    await assert.rejects(edit(change), { status: 409, code: "published_event_listing" });
  }
  assert.deepEqual(await f.read(), original);
  await assert.rejects(updateBinderItem(f.env, { id: "b" } as AuthUser, id, item), { status: 404 });
  await edit({ quantity: 1 });
  assert.equal((await f.read()).items[0].quantity, 1);
  await edit({ quantity: 4 });
  assert.equal((await f.read()).items[0].quantity, 2);
  await hideEventBinder(f.env, f.owner, "2027-03", { visibility: "private" });
  await assert.rejects(edit({ cardUuid: "other" }), { status: 409 });
  await hideEventBinder(f.env, f.owner, "2027-01", { visibility: "archived" });
  await edit({ cardUuid: "other" });
  assert.equal((await f.read()).items[0].cardUuid, "other");
});

test("Chicago conversion credits successful inserts once, never edits, retries or failed saves", async t => {
  const { chicagoInteraction, chicagoOutcome } = await import("../src/chicagoFunnel");
  const f = eventFixture(3);
  t.after(() => f.db.close());
  f.env.EVENT_BINDERS_ENABLED = "true";
  f.db.exec(readFileSync(new URL("../migrations/0048_chicago_funnel.sql", import.meta.url), "utf8"));
  const visit = { chicagoVisit: crypto.randomUUID(), stage: "visit" };
  const totals = () => Object.values(f.db.prepare("SELECT count(*),count(signed_in),count(started),count(created),count(published),count(proposed) FROM chicago_funnel").get()!);
  const save = (visibility: string, quantity: number, key = visit.chicagoVisit) =>
    saveEventBinder(f.env, f.owner, "2027-03", { chicagoVisit: key, visibility, entries: [{ listingId: "item0", quantity }] });
  await assert.rejects(chicagoInteraction(f.env, { ...visit, stage: "created" }, true));
  await assert.rejects(chicagoInteraction(f.env, { ...visit, chicagoVisit: "invalid" }, true));
  await chicagoInteraction(f.env, visit, false);
  await chicagoInteraction(f.env, visit, false);
  await chicagoInteraction(f.env, { ...visit, stage: "start" }, false);
  assert.deepEqual(totals(), [1,0,0,0,0,0]);
  await chicagoInteraction(f.env, { ...visit, stage: "start" }, true);
  await assert.rejects(save("public", 99));
  assert.deepEqual(totals(), [1,1,1,0,0,0]);
  await save("private", 1);
  await save("private", 1);
  assert.deepEqual(totals(), [1,1,1,1,0,0]);
  await save("public", 1);
  await chicagoOutcome(f.env, visit, "proposal");
  const other = { ...visit, chicagoVisit: crypto.randomUUID() };
  await chicagoInteraction(f.env, other, true);
  await save("public", 1, other.chicagoVisit);
  assert.deepEqual(totals(), [2,2,1,1,1,1]);
  await chicagoInteraction(f.env, { ...visit, chicagoVisit: crypto.randomUUID() }, false, Date.now()+3*86400000);
  assert.deepEqual(totals(), [1,0,0,0,0,0]);
});

test("pilot funnel report uses unique converting browsers and bounds late outcomes", t => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(readFileSync(new URL("../migrations/0048_chicago_funnel.sql", import.meta.url), "utf8"));
  const sql = readFileSync(new URL("../../scripts/chicago-funnel.sql", import.meta.url), "utf8")
    .replace("unixepoch('now')", "unixepoch('2026-12-30')");
  const report = () => db.prepare(sql).get()!;
  assert.equal(report().creation_pct, null);
  const end = Date.parse("2026-12-29T17:56:06Z");
  const add = db.prepare("INSERT INTO chicago_funnel(visit,visited,created) VALUES(?,?,?)");
  add.run("a", end-6000000, end-500);
  add.run("b", end-10000, end+1000);
  add.run("c", end+1000, null);
  assert.deepEqual(Object.values(report()), [2,0,0,1,0,0,50,1,1]);
});
