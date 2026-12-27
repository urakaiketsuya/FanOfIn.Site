import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { chicagoFixture } from "../integration/chicago-fixture.mjs";

const name = "fanofin-binder-staging";
const config = "wrangler.staging.jsonc";
const settings = JSON.parse(readFileSync(config, "utf8"));
assert.equal(settings.name, name);
assert.equal(settings.main, "test/staging/worker.ts");
assert.equal(settings.vars.EVENT_BINDERS_ENABLED, "false");
assert.equal(settings.d1_databases.length, 1);
assert.equal(settings.d1_databases[0].database_name, name);
assert.equal(settings.d1_databases[0].database_id, "240a4eac-43fd-4149-8d0f-240be3285e08");
const url = "https://fanofin-binder-staging.fanofin-match-ingestion-worker.workers.dev/v1/trade/events/ascent-chicago-2027";
function wrangler(...args) {
  return execFileSync(process.execPath, ["../node_modules/wrangler/bin/wrangler.js", ...args, "-c", config],
    { encoding: "utf8", timeout: 90000 });
}
function sql(command) {
  const result = JSON.parse(wrangler("d1", "execute", name, "--remote", "--json", "--command", command));
  assert.ok(result.length && result.every(r => r.success));
  return result.at(-1).results;
}
const counts = () => sql(`SELECT (SELECT count(*) FROM users) users,
  (SELECT count(*) FROM event_binder_entries) entries,
  (SELECT group_concat(id) FROM trade_event_catalog WHERE publication_state='published') published`)[0];
const expected = { users: 201, entries: 16080, published: "2027-03" };
const before = counts();
if (!before.users) {
  assert.deepEqual(before, { users: 0, entries: 0, published: null });
  sql(chicagoFixture().join(";\n"));
}
assert.deepEqual(counts(), expected);
console.log("Verified staging fixture", expected);

// Only the hash reaches Wrangler. The session also expires if the runner is interrupted.
const id = randomUUID(), token = randomBytes(32).toString("hex");
const hash = createHash("sha256").update(token).digest("hex");
const now = new Date().toISOString(), expires = new Date(Date.now() + 600000).toISOString();
const queries = ["", "?kind=available&q=pilot+card", "?matches=1", "?matches=1&page=17"];
async function request(query, signed = true) {
  const start = performance.now();
  const response = await fetch(url + query, { redirect: "error", signal: AbortSignal.timeout(30000),
    headers: signed ? { Cookie: "fanofin_session=" + token } : {} });
  const body = await response.text();
  return { status: response.status, body, elapsed: Math.round(performance.now()-start),
    server: Number(response.headers.get("server-timing")?.split("dur=")[1]) };
}
async function gate(status) {
  for (let retry = 0; retry < 10; retry++) {
    const r = await request("");
    if (r.status === status) return;
    if (![200,404].includes(r.status)) throw Error("Gate returned " + r.status + " " + r.body.slice(0,150));
    await wait(1500);
  }
  throw Error("Gate did not reach " + status);
}
const baseline = new Map();
async function measure(index) {
  const r = await request(queries[index]);
  assert.equal(r.status, 200, r.body.slice(0, 150));
  const data = JSON.parse(r.body);
  assert.equal(data.total, index >= 2 ? 200 : 201);
  assert.equal(data.page, index === 3 ? 17 : 1);
  assert.equal(data.traders.length, index === 3 ? 8 : 12);
  if (index >= 2) for (const t of data.traders) {
    assert.equal(t.match.give.length, 40);
    assert.equal(t.match.receive.length, 40);
  }
  const digest = createHash("sha256").update(r.body).digest("hex");
  if (!baseline.has(index)) baseline.set(index, digest);
  assert.equal(digest, baseline.get(index));
  return { index, ms: r.elapsed, directoryMs: r.server };
}
sql(`INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at,authenticated_at)
  VALUES('${id}','p0','${hash}','${expires}','${now}','${now}','${now}')`);
try {
  await gate(404);
  console.log(wrangler("deploy", "--var", "EVENT_BINDERS_ENABLED:true"));
  // Wait for edge propagation outside the timed waves. Do not retry measured reads.
  await wait(75000);
  await gate(200);
  assert.equal((await request("", false)).status, 404);
  const failures = [];
  for (const concurrency of [1,2,4,8]) {
    const results = [];
    const started = Date.now();
    const start = performance.now();
    for (let offset = 0; offset < 16; offset += concurrency) {
      const wave = await Promise.allSettled(Array.from({ length: concurrency }, (_, i) => measure((offset+i)%4)));
      for (const result of wave) {
        if (result.status === "rejected") failures.push(result.reason);
        else results.push(result.value);
      }
    }
    console.log(JSON.stringify({ concurrency, started, seconds: (performance.now()-start)/1000, results }));
  }
  console.log("Response hashes", Object.fromEntries(baseline));
  if (failures.length) throw new AggregateError(failures, "Chicago requests failed");
} finally {
  try {
    console.log(wrangler("deploy"));
    await gate(404);
  } finally {
    sql(`DELETE FROM sessions WHERE id='${id}' AND user_id='p0'`);
  }
  assert.deepEqual(counts(), expected);
  console.log("Staging disabled, test session removed and entries preserved.");
}
