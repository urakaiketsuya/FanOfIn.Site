import assert from "node:assert/strict";
import { createSessionForUser, type Env } from "../../src/auth";
import { withLocalD1 } from "./local-d1";
import { seedMixed, cleanupMixed } from "../staging/mixed.mjs";
import { chicagoFixture } from "./chicago-fixture.mjs";
import worker from "../staging/worker";

await withLocalD1(async db => {
  const env = { ACCOUNT_DB:db, ALLOWED_ORIGINS:"https://staging.invalid", EVENT_BINDERS_ENABLED:"true" } as Env;
  await db.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE id='2027-03'").run();
  await db.batch(seedMixed.map((sql:string)=>db.prepare(sql)));
  const cookies = await Promise.all(["m0","m1","m2","m3"].map(async id =>
    (await createSessionForUser(env,id)).cookie.split(";")[0]));
  const url = "https://staging.invalid/v1/trade/events/ascent-chicago-2027";
  function call(index:number, path="", body?:unknown, marker=true) {
    return worker.fetch(new Request(url+path,{
      method:body ? "POST" : "GET",
      headers:{ Cookie:cookies[index], ...(marker && {"X-Staging-Mixed":"1"}) },
      body:JSON.stringify(body),
    }),env).then(response => {
      if ([200,409].includes(response.status)) {
        const written = Number(response.headers.get("X-Staging-Rows-Written"));
        assert.ok(Number(response.headers.get("X-Staging-Rows-Read")) > 0);
        if (body && response.status===200) assert.ok(written>0);
        else assert.equal(written,0);
      }
      return response;
    });
  }
  // Only 64 of 8,032 listings are selected. Even one scan of the private
  // inventory exceeds this budget, with room for many probes per selection.
  const search = await call(2,"?q=private-");
  assert.equal(search.status,200);
  assert.equal((await search.json() as {total:number}).total,0);
  const reads = Number(search.headers.get("X-Staging-Rows-Read"));
  assert.ok(reads < 4000, `Sparse search read ${reads} rows`);
  async function available() {
    const response = await call(2,"/binders/m0");
    assert.equal(response.status,200);
    const data = await response.json() as {traders:{available:number}[]};
    return data.traders[0].available;
  }
  assert.equal((await call(2,"/binders/m1")).status,404);
  assert.equal((await call(0,"",{op:"offer",target:"m1"},false)).status,404);
  assert.equal((await call(0,"",{op:"offer",target:"m7"})).status,404);
  assert.equal(await available(),4);
  const offers = await Promise.all([1,3].map(async index => {
    const response = await call(0,"",{op:"offer",target:"m"+index});
    assert.equal(response.status,200);
    return { index, target:(await response.json() as {id:string}).id };
  }));
  const change = (op:string) => Promise.all(offers.map(async ({index,target}) =>
    (await call(index,"",{op,target})).status));
  assert.deepEqual((await change("accepted")).sort(),[200,409]);
  assert.equal(await available(),3);
  assert.deepEqual(await change("cancelled"),[200,200]);
  assert.equal(await available(),4);
  await db.batch(cleanupMixed.map((sql:string)=>db.prepare(sql)));
  assert.equal(await db.prepare("SELECT count(*) FROM trades").first("count(*)"),0);

  // Guard both inventory paths against rereading every event selection.
  // The eight mixed owners select eight cards each alongside 201 full binders.
  await db.batch([...chicagoFixture(),...seedMixed].map(sql=>db.prepare(sql)));
  cookies[2] = (await createSessionForUser(env,"m2")).cookie.split(";")[0];
  for (const [query,budget] of [["?q=pilot",140000],["?matches=1",50000]] as const) {
    const response = await call(2,query);
    assert.equal(response.status,200);
    const data = await response.json() as {total:number};
    assert.ok(data.total>=200);
    const count = Number(response.headers.get("X-Staging-Rows-Read"));
    console.log(query,count);
    assert.ok(count < budget, `${query} read ${count} rows`);
  }
});
