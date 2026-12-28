import { levels, sparseLayout } from "./sparse.mjs";
import { seedMixed, cleanupMixed, runMixed } from "./mixed.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { layoutChange, layoutQuery, validLayout } from "./dense.mjs";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { sustainedReads } from "./sustained.mjs";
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
const paced = process.argv.includes("--sparse-paced");
const soak = process.argv.includes("--sparse-soak");
const sparse = soak || paced || process.argv.includes("--sparse");
const mixed = sparse || process.argv.includes("--mixed");
if (mixed) assert.equal(process.argv.length,3);
const before = counts();
if (process.argv.includes("--restore-mixed")) {
  assert.equal(process.argv.length, 3);
  const extra = (16144-before.entries)/72;
  assert.ok(levels.includes(extra));
  assert.deepEqual(before, { ...expected, users: 209, entries: 16144-72*extra });
  assert.equal(sql("SELECT count(*) n FROM users WHERE id GLOB 'm[0-7]' AND google_subject='mixed-'||id")[0].n, 8);
  assert.equal(sql("SELECT count(*) n FROM sessions WHERE expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')")[0].n, 0);
  if (extra) restoreSparse(sparseLayout(extra));
  restoreMixed();
  process.exit(0);
}
if (!before.users) {
  assert.deepEqual(before, { users: 0, entries: 0, published: null });
  sql(chicagoFixture().join(";\n"));
}
assert.deepEqual(counts(), expected);
console.log("Verified staging fixture", expected);

// Only the hash reaches Wrangler. The session also expires if the runner is interrupted.
const searchHeavy = process.argv.includes("--search-heavy");
const dense = process.argv.includes("--dense");
assert.ok(!(dense && searchHeavy), "Run one scenario at a time");
const sustained = mixed || dense || searchHeavy || process.argv.includes("--sustained");
function importFixture(command) {
  const dir = mkdtempSync(join(tmpdir(), "chicago-staging-"));
  try {
    const file = join(dir, "layout.sql");
    writeFileSync(file, command);
    // One atomic remote import per layout change.
    wrangler("d1", "execute", name, "--remote", "--file", file, "--yes");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
function setLayout(target) {
  importFixture(layoutChange(target));
  assert.deepEqual(sql(layoutQuery(target))[0], validLayout);
  console.log("Verified fixture layout", target ? "dense" : "original");
}
assert.equal(sql("SELECT count(*) n FROM sessions")[0].n, 0, "Staging sessions already exist");
if (process.argv.includes("--restore-layout")) {
  assert.deepEqual(sql(layoutQuery(true))[0], validLayout);
  setLayout(false);
  process.exit(0);
}
assert.deepEqual(sql(layoutQuery(false))[0], validLayout);
console.log("Scenario", sparse ? process.argv[2] : mixed ? "mixed" : dense ? "dense" : searchHeavy ? "search-heavy" : "original");
const sessions = Array.from({ length: sustained ? 8 : 1 }, (_, i) => {
  const token = randomBytes(32).toString("hex");
  return { id: randomUUID(), viewer: (mixed ? "m" : "p") + i, token, hash: createHash("sha256").update(token).digest("hex") };
});
// Allow setup, edge propagation and the signed rollback probe outside the timed window.
const sessionMinutes = soak ? 20 : 10;
const now = new Date().toISOString(), expires = new Date(Date.now() + sessionMinutes * 60000).toISOString();
const queries = searchHeavy
  ? ["?q=pilot+card+1", "?kind=available&q=pilot+card", "?matches=1", "?kind=wanted&q=pilot+card"]
  : ["", "?kind=available&q=pilot+card", "?matches=1", "?matches=1&page=17"];
async function request(query, signed = true, account = 0, mutation) {
  const start = performance.now();
  const response = await fetch(url + query, { redirect: "error", signal: AbortSignal.timeout(30000),
    ...(mutation && {method:"POST", body:JSON.stringify(mutation)}),
    headers: signed ? { ...(mutation && {"X-Staging-Mixed":"1"}), Cookie: "fanofin_session=" + sessions[account].token } : {} });
  const body = await response.text();
  return { status: response.status, overload: response.headers.get("X-Staging-D1-Overload") === "1", body, elapsed: Math.round(performance.now()-start),
    rowsRead: Number(response.headers.get("X-Staging-Rows-Read") ?? NaN),
    rowsWritten: Number(response.headers.get("X-Staging-Rows-Written") ?? NaN),
    partial: response.headers.get("X-Staging-Partial")==="true",
    sqlMs: Number(response.headers.get("X-Staging-SQL-Ms") ?? NaN),
    server: Number(response.headers.get("server-timing")?.split("dur=")[1]) };
}
async function gate(status) {
  // Allow the same propagation window on shutdown as on startup.
  for (let retry = 0; retry < 50; retry++) {
    const r = await request("");
    if (r.status === status) return;
    if (![200,404].includes(r.status)) throw Error("Gate returned " + r.status + " " + r.body.slice(0,150));
    await wait(1500);
  }
  throw Error("Gate did not reach " + status);
}
const baseline = new Map();
async function measure(index, account = 0) {
  const r = await request(queries[index], true, account);
  if (r.status === 503 && r.overload) return { index, account, overload: true, ms: r.elapsed };
  const viewer = sessions[account].viewer;
  assert.equal(r.status, 200, r.body.slice(0, 150));
  const data = JSON.parse(r.body);
  const params = new URLSearchParams(queries[index]);
  const matching = params.has("matches");
  const single = !dense && account !== 0 && matching;
  const last = !single && params.has("page");
  assert.equal(data.total, single ? 1 : matching ? (dense ? 193 : 200) : 201);
  assert.equal(data.page, last ? 17 : 1);
  assert.equal(data.traders.length, single ? 1 : last ? (dense ? 1 : 8) : 12);
  if (params.has("q")) for (const t of data.traders) {
    assert.ok(t.items.length > 0);
    for (const item of t.items) {
      assert.ok(item.cardName.toLowerCase().includes(params.get("q")));
      if (params.has("kind")) assert.equal(item.kind, params.get("kind"));
    }
  }
  if (matching) for (const t of data.traders) {
    assert.equal(data.matching.binderId, viewer);
    assert.notEqual(t.id, viewer);
    if (single) assert.equal(t.id, "p0");
    if (dense) assert.ok(!/^p[0-7]$/.test(t.id));
    assert.ok(t.match.give.every(line => line.id.startsWith(viewer + "-")));
    assert.ok(t.match.receive.every(line => line.id.startsWith(t.id + "-")));
    assert.equal(t.match.give.length, 40);
    assert.equal(t.match.receive.length, 40);
  }
  const digest = createHash("sha256").update(r.body).digest("hex");
  const key = account ? viewer + ":" + index : index;
  if (!baseline.has(key)) baseline.set(key, digest);
  assert.equal(digest, baseline.get(key));
  return { index, ms: r.elapsed, directoryMs: r.server, rowsRead: r.rowsRead, sqlMs: r.sqlMs };
}
function removeSessions() {
  const ids = sessions.map(s => `'${s.id}'`).join(",");
  sql(`DELETE FROM sessions WHERE id IN (${ids})`);
  assert.equal(sql(`SELECT COUNT(*) n FROM sessions WHERE id IN (${ids})`)[0].n, 0);
}

async function rehearse() {
  sql(`INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at,authenticated_at)
    VALUES ${sessions.map(({ id, viewer, hash }) =>
      `('${id}','${viewer}','${hash}','${expires}','${now}','${now}','${now}')`).join(",")}`);
  if (process.argv.includes("--verify-disabled")) {
    // Anonymous requests also return 404 when enabled. Probe with a live session.
    try {
      await gate(404);
    } finally {
      removeSessions();
    }
    assert.deepEqual(counts(), expected);
    console.log("Authenticated staging request returned 404 and the probe session was removed.");
    return;
  }
  try {
    await gate(404);
    if (dense) setLayout(true);
    console.log(wrangler("deploy", "--var", "EVENT_BINDERS_ENABLED:true"));
    // Wait for edge propagation outside the timed waves. Do not retry measured reads.
    await wait(75000);
    await gate(200);
    assert.equal((await request("", false)).status, 404);
    if (sparse) {
      const waves = soak ? 600 : paced ? 30 : 60;
      const offers = 2 * (waves/3 - 1);
      const cohorts = soak ? levels.slice(-1) : paced ? levels.slice(1) : levels;
      for (const extra of cohorts) {
        console.log("Sparse binders",8+extra);
        const layout = extra && sparseLayout(extra);
        if (layout) {
          assert.deepEqual(sql(layout.check)[0],layout.before);
          importFixture(layout.seed.join(";\n")+";");
        }
        try {
          if (layout) assert.deepEqual(sql(layout.check)[0],layout.after);
          await runMixed(request,waves,paced ? 2000 : 1000);
          assert.deepEqual(sql("SELECT count(*) n, sum(status='cancelled') cancelled, (SELECT count(*) FROM trade_card_reservations) reserved FROM trades")[0],
            {n:offers,cancelled:offers,reserved:0});
          sql(cleanupMixed[0]);
        } finally {
          if (layout) restoreSparse(layout);
        }
      }
    } else if (mixed) {
      await runMixed(request);
      assert.deepEqual(sql("SELECT count(*) n, sum(status='cancelled') cancelled, (SELECT count(*) FROM trade_card_reservations) reserved FROM trades")[0],
        {n:118,cancelled:118,reserved:0});
    } else if (sustained) {
      await sustainedReads(measure);
      assert.equal(baseline.size, 32);
    } else {
      const failures = [];
      for (const concurrency of [1,2,4,8]) {
        const results = [];
        const started = Date.now();
        const start = performance.now();
        for (let offset = 0; offset < 16; offset += concurrency) {
          const wave = await Promise.allSettled(Array.from({ length: concurrency }, (_, i) => measure((offset+i)%4)));
          for (const result of wave) {
            if (result.status === "rejected") failures.push(result.reason);
            else if (result.value.overload) failures.push(new Error("D1 overloaded"));
            else results.push(result.value);
          }
        }
        console.log(JSON.stringify({ concurrency, started, seconds: (performance.now()-start)/1000, results }));
      }
      console.log("Response hashes", Object.fromEntries(baseline));
      if (failures.length) throw new AggregateError(failures, "Chicago requests failed");
    }
  } finally {
    try {
      console.log(wrangler("deploy"));
      await gate(404);
    } finally {
      removeSessions();
      if (dense && sql(layoutQuery(false))[0].listings !== validLayout.listings) setLayout(false);
      if (!mixed) assert.deepEqual(sql(layoutQuery(false))[0], validLayout);
    }
    if (!mixed) assert.deepEqual(counts(), expected);
    console.log("Staging disabled, test session removed and entries preserved.");
  }
}

if (mixed) {
  assert.equal(sql("SELECT COUNT(*) n FROM users WHERE id GLOB 'm[0-7]'")[0].n, 0);
  try {
    importFixture(seedMixed.join(";\n")+";");
    await rehearse();
  } finally {
    restoreMixed();
  }
} else {
  await rehearse();
}

function restoreMixed() {
  importFixture(cleanupMixed.join(";\n")+";");
  assert.deepEqual(counts(), expected);
  assert.deepEqual(sql(layoutQuery(false))[0], validLayout);
  assert.equal(sql("SELECT count(*) n FROM sessions")[0].n, 0);
  console.log("Mixed accounts removed and baseline restored.");
}

function restoreSparse(layout) {
  assert.deepEqual(sql(layout.check)[0],layout.after);
  importFixture(layout.restore.join(";\n")+";");
  assert.deepEqual(sql(layout.check)[0],layout.before);
}
