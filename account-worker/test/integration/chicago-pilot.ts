import { chicagoFixture } from "./chicago-fixture.mjs";
import assert from "node:assert/strict";
import { createSessionForUser, type Env } from "../../src/auth";
import worker from "../../src/index";
import { withLocalD1 } from "./local-d1";
import type { EventDirectory } from "@gatcg/shared";

// Every partner offers the viewer's 40 wants and wants all 40 of their offers.
// High overlap exercises ranking before pagination, even on the last page.
await withLocalD1(async db => {
  const origin = "http://localhost:5173";
  const env = { ACCOUNT_DB: db, ALLOWED_ORIGINS: origin, EVENT_BINDERS_ENABLED: "false" } as Env;
  const directory = "trade/events/ascent-chicago-2027";
  await db.batch(chicagoFixture().map(sql => db.prepare(sql)));
  const cookie = (await createSessionForUser(env, "p0")).cookie.split(";")[0];
  const get = (path: string) => worker.fetch(new Request("http://localhost:8788/v1/" + path,
    { headers: { Origin: origin, Cookie: cookie } }), env);
  assert.equal((await get(directory)).status, 404);
  env.EVENT_BINDERS_ENABLED = "true";
  const catalog = await (await get("trade/events")).json() as { events: { id: string }[] };
  assert.deepEqual(catalog.events.map(e => e.id), ["2027-03"]);
  for (const query of ["", "?kind=available&q=pilot+card", "?matches=1", "?matches=1&page=17"]) {
    for (let run = 1; run <= 3; run++) {
      const start = performance.now(), cpu = process.cpuUsage(), heap = process.memoryUsage().heapUsed;
      const response = await get(directory + query);
      const body = await response.text();
      const elapsed = performance.now() - start, usage = process.cpuUsage(cpu);
      const heapDelta = process.memoryUsage().heapUsed - heap;
      assert.equal(response.status, 200, body.slice(0, 200));
      const result = JSON.parse(body) as EventDirectory;
      assert.equal(result.total, query.includes("matches") ? 200 : 201);
      assert.equal(result.traders.length, query.includes("page=17") ? 8 : 12);
      if (query.includes("matches")) for (const trader of result.traders) {
        assert.equal(trader.match?.give.length, 40);
        assert.equal(trader.match?.receive.length, 40);
      }
      console.log({ query, run, ms: Math.round(elapsed), nodeCpuMs: Math.round((usage.user + usage.system) / 1000),
        heapDeltaMiB: Math.round(heapDelta / 1048576), bytes: Buffer.byteLength(body) });
    }
  }
  env.EVENT_BINDERS_ENABLED = "false";
  assert.equal((await get(directory + "?matches=1")).status, 404);
  assert.equal((await get("me/binder")).status, 200);
  assert.equal(await db.prepare("SELECT COUNT(*) n FROM event_binder_entries").first("n"), 16080);
  console.log("Chicago pilot rollback passed.");
});
