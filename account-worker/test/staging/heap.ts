// Local workerd isolate only. Inspector samples exclude native memory and D1.
import assert from "node:assert/strict";
import { once } from "node:events";
import { build } from "esbuild";
import { createSessionForUser, type Env } from "../../src/auth";
import { chicagoFixture } from "../integration/chicago-fixture.mjs";
import { withLocalD1 } from "../integration/local-d1";

const bundle = await build({ entryPoints: ["test/staging/worker.ts"], format: "esm", bundle: true, write: false });
await withLocalD1(async (db, runtime) => {
  await db.batch(chicagoFixture().map((sql: string) => db.prepare(sql)));
  const env = { ACCOUNT_DB: db, ALLOWED_ORIGINS: "https://staging.invalid" } as Env;
  const cookie = (await createSessionForUser(env, "p0")).cookie.split(";")[0];
  const inspector = await runtime.getInspectorURL();
  const socket = new WebSocket(new URL("/core:user:chicago", inspector));
  await once(socket, "open");
  let id = 0;
  async function sample() {
    socket.send(JSON.stringify({ id: ++id, method: "Runtime.getHeapUsage" }));
    const [event] = await once(socket, "message");
    const { result, error } = JSON.parse(event.data);
    assert.ok(result?.usedSize, JSON.stringify(error));
    return result.usedSize;
  }
  try {
    const queries = ["", "?kind=available&q=pilot+card", "?matches=1", "?matches=1&page=17"];
    const idle = await sample();
    let peak = idle, samples = 0;
    for (let wave = 0; wave < 2; wave++) {
      let done = false;
      const requests = Promise.all([...queries, ...queries].map(async query => {
        const response = await runtime.dispatchFetch("https://staging.invalid/v1/trade/events/ascent-chicago-2027" + query,
          { headers: { Cookie: cookie } });
        assert.equal(response.status, 200);
        const data = await response.json<{total:number}>();
        assert.equal(data.total, query.includes("matches") ? 200 : 201);
      })).finally(() => { done = true; });
      await Promise.all([requests, (async () => {
        do {
          peak = Math.max(peak, await sample());
          samples++;
          await new Promise(resolve => setTimeout(resolve, 5));
        } while (!done);
      })()]);
    }
    console.log({ idle, peak, samples });
  } finally {
    socket.close();
  }
}, bundle.outputFiles[0].text);
