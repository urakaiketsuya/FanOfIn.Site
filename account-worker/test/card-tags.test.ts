import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { listTagOverrides, listTagProposals, parseTagProposal, reviewTagProposals, reviewTagProposal, submitArtworkTags, submitTagProposal } from "../src/card-tags";
import type { AuthUser, Env } from "../src/auth";
function fixture() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter(file => file.endsWith(".sql")).sort()) db.exec(readFileSync(new URL(file, dir), "utf8"));
  db.exec("INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at) VALUES('a','a','a@example.test','A','now','now'),('b','b','b@example.test','B','now','now'),('mod','mod','mod@example.test','Mod','now','now')");
  db.exec("UPDATE users SET community_role = 'moderator' WHERE id = 'mod'");
  let beforeBatch: (() => void) | undefined;
  const prepare = (sql: string) => { let args: unknown[] = []; return {
    bind(...values: unknown[]) { args = values; return this; },
    async first() { return db.prepare(sql).get(...args as never[]) ?? null; },
    async all() { return { results: db.prepare(sql).all(...args as never[]).map(row => ({ ...row })) }; },
    run() { return { meta: db.prepare(sql).run(...args as never[]) }; },
  }; };
  const env = { ASSET_BASE_URL: "https://assets.example.test", ACCOUNT_DB: { prepare, async batch(statements: ReturnType<typeof prepare>[]) {
    const hook = beforeBatch; beforeBatch = undefined; hook?.();
    db.exec("BEGIN"); try { const results = []; for (const statement of statements) results.push(statement.run()); db.exec("COMMIT"); return results; } catch (error) { db.exec("ROLLBACK"); throw error; }
  } } } as unknown as Env;
  return { db, env, a: { id: "a" } as AuthUser, b: { id: "b" } as AuthUser, mod: { id: "mod" } as AuthUser, beforeBatch(hook: () => void) { beforeBatch = hook; } };
}
const input = () => ({ id: crypto.randomUUID(), tag: "Lorraine", action: "add", targets: [{ cardUuid: "card-a", editionUuid: "print-a" }], reason: "Lorraine appears in this artwork." });
function assets(t: Parameters<Parameters<typeof test>[1]>[0]) {
  t.mock.method(globalThis, "fetch", async (url: URL) => Response.json(url.pathname.endsWith("card-tag-targets.json") ? { cards: [{ uuid: "card-a", editions: [{ uuid: "print-a" }, { uuid: "print-b" }] }] } : { tags: [{ name: "Lorraine Allard" }, { name: "Mill" }] }));
}
test("validate shape, scope and batch limits", () => {
  assert.throws(() => parseTagProposal(null));
  assert.throws(() => parseTagProposal({ ...input(), targets: [] }));
  assert.throws(() => parseTagProposal({ ...input(), targets: Array(51).fill(input().targets[0]) }));
  assert.throws(() => parseTagProposal({ ...input(), targets: [input().targets[0], input().targets[0]] }));
  assert.throws(() => parseTagProposal({ ...input(), tag: "Mill" }));
  assert.throws(() => parseTagProposal({ ...input(), targets: [{ cardUuid: "card-a", editionUuid: null }] }));
  assert.equal(parseTagProposal(input()).tag, "Lorraine Allard");
  assert.equal(parseTagProposal({ ...input(), tag: "  Blue  Hair " }).tag, "Blue Hair");
});
test("pending suggestions are private and do not publish; retries and conflicts are safe", async t => {
  assets(t); const f = fixture(); try {
    const value = input();
    const saved = await submitTagProposal(f.env, f.a, value);
    assert.equal(saved.status, "pending");
    assert.deepEqual(await submitTagProposal(f.env, f.a, value), saved);
    assert.deepEqual(await listTagOverrides(f.env), []);
    assert.equal((await listTagProposals(f.env, f.b, false, 0)).proposals.length, 0);
    await assert.rejects(listTagProposals(f.env, f.a, true, 0), /Moderator/);
    await assert.rejects(reviewTagProposal(f.env, f.a, value.id, { decision: "approved" }), /Moderator/);
    await assert.rejects(submitTagProposal(f.env, f.b, value), /already in use/);
    await assert.rejects(submitTagProposal(f.env, f.a, { ...value, reason: "Different" }), /already in use/);
    const newTag = { ...input(), tag: "Invented" };
    assert.equal((await submitTagProposal(f.env, f.a, newTag)).status, "pending");
    await reviewTagProposal(f.env, f.mod, newTag.id, { decision: "approved" });
    const variant = { ...input(), tag: "invented", targets: [{ cardUuid: "card-a", editionUuid: "print-b" }] };
    await submitTagProposal(f.env, f.a, variant);
    await reviewTagProposal(f.env, f.mod, variant.id, { decision: "approved" });
    assert.equal((await listTagOverrides(f.env)).find(row => row.editionUuid === "print-b")?.tag, "invented");
    assert.ok((await listTagOverrides(f.env)).some(row => row.tag === "invented" && row.action === "add"));
    const removal = { ...input(), tag: "INVENTED", action: "remove" };
    await submitTagProposal(f.env, f.a, removal);
    await reviewTagProposal(f.env, f.mod, removal.id, { decision: "approved" });
    assert.equal((await listTagOverrides(f.env)).find(row => row.editionUuid === "print-a")?.action, "remove");
    await assert.rejects(submitTagProposal(f.env, f.a, { ...input(), targets: [{ cardUuid: "card-a", editionUuid: "wrong-print" }] }), /no longer available/);
  } finally { f.db.close(); }
});
test("approval and corrections publish atomically, preserve history and survive account deletion", async t => {
  assets(t); const f = fixture(); try {
    const value = input();
    await submitTagProposal(f.env, f.a, value);
    await reviewTagProposal(f.env, f.mod, value.id, { decision: "approved" });
    assert.deepEqual(await listTagOverrides(f.env), [{ cardUuid: "card-a", editionUuid: "print-a", tag: "Lorraine Allard", action: "add" }]);
    await assert.rejects(reviewTagProposal(f.env, f.mod, value.id, { decision: "rejected" }), /already been reviewed/);
    const correction = { ...input(), action: "remove" };
    await submitTagProposal(f.env, f.b, correction);
    await reviewTagProposal(f.env, f.mod, correction.id, { decision: "approved" });
    assert.equal((await listTagOverrides(f.env))[0].action, "remove");
    assert.equal((await listTagProposals(f.env, f.a, false, 0)).proposals[0].status, "approved");
    f.db.exec("DELETE FROM users WHERE id IN ('a', 'b', 'mod')");
    assert.equal((await listTagOverrides(f.env))[0].action, "remove");
  } finally { f.db.close(); }
});
test("a racing reviewer cannot publish after another decision; failed batches roll back", async t => {
  assets(t); const f = fixture(); try {
    const value = input(); await submitTagProposal(f.env, f.a, value);
    f.beforeBatch(() => f.db.prepare("UPDATE card_tag_proposals SET status = 'rejected' WHERE id = ?").run(value.id));
    await assert.rejects(reviewTagProposal(f.env, f.mod, value.id, { decision: "approved" }), /already been reviewed/);
    assert.deepEqual(await listTagOverrides(f.env), []);
    const next = input(); await submitTagProposal(f.env, f.a, next);
    f.db.exec("CREATE TRIGGER fail_override BEFORE INSERT ON card_tag_overrides BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    await assert.rejects(reviewTagProposal(f.env, f.mod, next.id, { decision: "approved" }), /test failure/);
    assert.equal((await listTagProposals(f.env, f.mod, true, 0)).proposals[0].status, "pending");
  } finally { f.db.close(); }
});

test("published validation rejects redirects without following them", async t => {
  t.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
    assert.equal(init.redirect, "manual");
    return new Response(null, { status: 302, headers: { Location: "https://unrelated.example.test" } });
  });
  const f = fixture(); try {
    await assert.rejects(submitTagProposal(f.env, f.a, input()), /temporarily unavailable/);
    assert.equal((await listTagProposals(f.env, f.a, false, 0)).proposals.length, 0);
  } finally { f.db.close(); }
});


test("published spoilers accept gameplay tags without inventing printings", async t => {
  t.mock.method(globalThis, "fetch", async (url: URL) => Response.json(
    url.pathname.includes("card-spoilers-") ? { cards: [{ name: "Casella, Sky's Cantatrice" }] }
      : url.pathname.endsWith("card-tag-targets.json") ? { cards: [] } : { tags: [{ name: "Mill" }] }
  ));
  const f = fixture();
  try {
    const value = { ...input(), tag: "Mill", targets: [{ cardUuid: "preview:casella-sky-s-cantatrice", editionUuid: null }] };
    assert.equal((await submitTagProposal(f.env, f.a, value)).status, "pending");
    await reviewTagProposal(f.env, f.mod, value.id, { decision: "approved" });
    assert.deepEqual(await listTagOverrides(f.env), [{ cardUuid: value.targets[0].cardUuid, editionUuid: null, tag: "Mill", action: "add" }]);
    await assert.rejects(submitTagProposal(f.env, f.a, { ...value, id: crypto.randomUUID(), targets: [{ cardUuid: "preview:invented", editionUuid: null }] }), /no longer available/);
  } finally { f.db.close(); }
});

test('administrator submissions auto-publish atomically; retries cannot overwrite later corrections', async t => {
  assets(t); const f = fixture(); try {
    f.db.exec("INSERT INTO admin_users(user_id) VALUES('a')");
    const value = input();
    f.db.exec("CREATE TRIGGER fail_auto_override BEFORE INSERT ON card_tag_overrides BEGIN SELECT RAISE(ABORT, 'auto failure'); END");
    await assert.rejects(submitTagProposal(f.env, f.a, value), /auto failure/);
    assert.equal(f.db.prepare('SELECT COUNT(*) AS total FROM card_tag_proposals').get()?.total, 0);
    f.db.exec('DROP TRIGGER fail_auto_override');
    const [saved, retry] = await Promise.all([submitTagProposal(f.env, f.a, value), submitTagProposal(f.env, f.a, value)]);
    assert.deepEqual(saved, retry); assert.equal(saved.status, 'approved'); assert.ok(saved.reviewedAt);
    assert.equal(f.db.prepare('SELECT reviewer_id FROM card_tag_proposals WHERE id=?').get(value.id)?.reviewer_id, 'a');
    assert.equal((await listTagOverrides(f.env))[0].action, 'add');
    const correction = { ...input(), action: 'remove' };
    assert.equal((await submitTagProposal(f.env, f.a, correction)).status, 'approved');
    await submitTagProposal(f.env, f.a, value);
    assert.equal((await listTagOverrides(f.env))[0].action, 'remove');
    await assert.rejects(submitTagProposal(f.env, f.b, value), /already in use/);
    assert.equal((await listTagProposals(f.env, f.mod, true, 0)).proposals.length, 0);
    // Reviewer and moderator privileges alone still require another review.
    f.db.exec("INSERT INTO card_tag_reviewers(user_id) VALUES('b')");
    assert.equal((await submitTagProposal(f.env, f.b, input())).status, 'pending');
    assert.equal((await submitTagProposal(f.env, f.mod, input())).status, 'pending');
    await assert.rejects(submitTagProposal(f.env, f.a, { ...input(), targets: [{ cardUuid: 'card-a', editionUuid: 'missing' }] }), /no longer available/);
  } finally { f.db.close(); }
});

test("one artwork accepts mixed changes, validates scope and retries as a unit", async t => {
  const f = fixture();
  try {
    const add = { ...input(), reason: "" };
    const remove = { ...input(), action: "remove", tag: "Castle" };
    const create = { ...input(), tag: "Moon" };
    t.mock.method(globalThis, "fetch", async (url: URL) => Response.json(url.pathname.endsWith("card-tag-targets.json")
      ? { cards: [{ uuid: "card-a", editions: [{ uuid: "print-a" }, { uuid: "print-b" }] }] }
      : { tags: [{ name: "Lorraine Allard" }, { name: "Castle" }] }));
    await assert.rejects(submitArtworkTags(f.env, f.a, [add, { ...create, reason: "" }]), /reason/);
    await assert.rejects(submitArtworkTags(f.env, f.a, [add, { ...remove, reason: "" }]), /Explain/);
    await assert.rejects(submitArtworkTags(f.env, f.a, [add, input()]), /Duplicate/);
    await assert.rejects(submitArtworkTags(f.env, f.a, [add, { ...remove, targets: [{ cardUuid: "card-a", editionUuid: "print-b" }] }]), /one printing/);
    assert.equal((await listTagProposals(f.env, f.a, false, 0)).proposals.length, 0);
    const values = [add, remove, create];
    const result = await submitArtworkTags(f.env, f.a, values);
    assert.equal(result.length, 3);
    assert.ok(result.every(p => p.status === "pending"));
    assert.deepEqual(await submitArtworkTags(f.env, f.a, values), result);
    await assert.rejects(submitArtworkTags(f.env, f.b, values), /already in use/);
    await assert.rejects(submitArtworkTags(f.env, f.a, [add, { ...create, id: crypto.randomUUID() }]), /already in use/);
    await reviewTagProposal(f.env, f.mod, add.id, { decision: "approved" });
    assert.equal((await listTagOverrides(f.env)).length, 1);
  } finally { f.db.close(); }
});

test("limit and concurrent conflicts cannot partially submit an artwork", async t => {
  assets(t);
  const f = fixture();
  try {
    const changes = [input(), { ...input(), tag: "Island" }];
    const insert = f.db.prepare("INSERT INTO card_tag_proposals (id,user_id,payload,created_at) VALUES (?, 'a', '{}','now')");
    for (let i = 0; i < 99; i++) insert.run(String(i));
    await assert.rejects(submitArtworkTags(f.env, f.a, changes), /limit/);
    assert.equal(f.db.prepare("SELECT COUNT(*) AS n FROM card_tag_proposals").get()?.n, 99);
    f.beforeBatch(() => { insert.run(changes[0].id); });
    await assert.rejects(submitArtworkTags(f.env, f.b, changes), /already in use/);
    assert.equal((await listTagProposals(f.env, f.b, false, 0)).proposals.length, 0);
  } finally { f.db.close(); }
});

test("an admin artwork write rolls back every tag on override failure", async t => {
  assets(t);
  const f = fixture();
  try {
    f.db.exec("INSERT INTO admin_users(user_id) VALUES('a')");
    const changes = [input(), { ...input(), tag: "Island" }];
    f.db.exec("CREATE TRIGGER fail_second BEFORE INSERT ON card_tag_overrides WHEN new.tag = 'island' BEGIN SELECT RAISE(ABORT, 'rollback'); END");
    await assert.rejects(submitArtworkTags(f.env, f.a, changes), /rollback/);
    assert.deepEqual(await listTagOverrides(f.env), []);
    assert.equal((await listTagProposals(f.env, f.a, false, 0)).proposals.length, 0);
    f.db.exec("DROP TRIGGER fail_second");
    const saved = await submitArtworkTags(f.env, f.a, changes);
    assert.ok(saved.every(p => p.status === "approved"));
    assert.equal((await listTagOverrides(f.env)).length, 2);
  } finally { f.db.close(); }
});

test("bulk reviews resolve aliases, reject conflicting edits and scope history by owner and status", async t => {
  assets(t); const f = fixture();
  try {
    const add = input(), remove = { ...input(), tag: "Lorraine Allard", action: "remove" };
    const other = { ...input(), targets: [{ cardUuid: "card-a", editionUuid: "print-b" }] };
    for (const row of [add, remove, other]) await submitTagProposal(f.env, f.a, row);
    const approve = { ids: [add.id, other.id], decision: "approved" };
    await assert.rejects(reviewTagProposals(f.env, f.a, approve), /Moderator/);
    await assert.rejects(reviewTagProposals(f.env, f.mod, { ...approve, ids: [add.id, add.id] }), /distinct/);
    await assert.rejects(reviewTagProposals(f.env, f.mod, { ...approve, ids: [add.id, remove.id] }), /opposing/);
    assert.deepEqual(await listTagOverrides(f.env), []);
    await reviewTagProposals(f.env, f.mod, approve);
    assert.equal((await listTagOverrides(f.env)).length, 2);
    assert.equal((await listTagProposals(f.env, f.a, false, 0, "approved")).proposals.length, 2);
    assert.equal((await listTagProposals(f.env, f.b, false, 0, "approved")).proposals.length, 0);
    assert.equal((await listTagProposals(f.env, f.a, false, 0, "pending")).proposals[0].id, remove.id);
    await assert.rejects(listTagProposals(f.env, f.mod, true, 0, "approved"), /filter/);
  } finally { f.db.close(); }
});

test("one concurrent decision prevents the entire bulk write", async t => {
  assets(t); const f = fixture();
  try {
    const first = input(), second = input();
    for (const row of [first, second]) await submitTagProposal(f.env, f.a, row);
    f.beforeBatch(() => f.db.prepare("UPDATE card_tag_proposals SET status = 'rejected' WHERE id = ?").run(second.id));
    await assert.rejects(reviewTagProposals(f.env, f.mod, { ids: [first.id, second.id], decision: "approved" }), /already been reviewed/);
    assert.deepEqual(await listTagOverrides(f.env), []);
    assert.equal((await listTagProposals(f.env, f.mod, true, 0)).proposals[0].id, first.id);
  } finally { f.db.close(); }
});
