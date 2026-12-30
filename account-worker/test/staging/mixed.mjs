import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { summary, directoryCosts } from "./sustained.mjs";

const users = "id GLOB 'm[0-7]' AND google_subject='mixed-'||id";
export const cleanupMixed = [
  // Release before cascading deletion, including after an interrupted wave.
  `DELETE FROM trades WHERE sender_user_id IN (SELECT id FROM users WHERE ${users})`,
  `DELETE FROM users WHERE ${users}`,
];
export const seedMixed = [
  `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM n WHERE i<7)
   INSERT INTO users(id,google_subject,email,display_name,profile_slug,profile_discoverable,created_at,updated_at)
   SELECT 'm'||i,'mixed-m'||i,'mixed'||i||'@test','Mixed '||i,'mixed-'||i,1,'now','now' FROM n`,
  `INSERT INTO event_binders(id,user_id,event_id,visibility,updated_at)
   SELECT id,id,'2027-03','public','now' FROM users WHERE ${users}`,
  `WITH RECURSIVE n(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM n WHERE i<1003),
   cards AS (SELECT id,i,CASE WHEN i>=8 THEN 'private-'||i ELSE 'card-'||
     (i%4 + CASE WHEN (i<4)=(id IN ('m0','m2','m4','m6')) THEN 0 ELSE 40 END) END card
     FROM users CROSS JOIN n WHERE ${users})
   INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,edition_uuid,finish,quantity,updated_at)
   SELECT id||'-'||i,id,CASE WHEN i BETWEEN 4 AND 7 THEN 'wanted' ELSE 'available' END,
     card,card,'edition-'||card,'foil',2,'now' FROM cards`,
  `INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,finish,owned_quantity,updated_at)
   SELECT user_id,card_uuid,card_name,edition_uuid,finish,2,'now' FROM binder_items
   WHERE user_id GLOB 'm[0-7]' AND kind='available'`,
  `INSERT INTO collection_card_tracking(user_id,card_uuid,card_name,loans_json,updated_at)
   SELECT user_id,card_uuid,card_name,'[{"quantity":1,"borrower":"hidden borrower"}]','now'
   FROM binder_items WHERE user_id GLOB 'm[0-7]' AND id=user_id||'-0'`,
  `INSERT INTO event_binder_entries SELECT user_id,user_id,id,2 FROM binder_items
   WHERE user_id GLOB 'm[0-7]' AND substr(id,4) GLOB '[0-7]'`,
];

export async function runMixed(request, waves = 180, interval = 1000) {
  const results = [], ids = new Map();
  let races = 0, releases = 0, maxLagMs = 0, lateWaves = 0;
  // Anchor waves to the start, with a barrier for dependent trade actions.
  // Never build a backlog of bursts after a slow response.
  let next = performance.now();
  const start = next;
  for (let wave = 0; wave < waves; wave++) {
    const sent = performance.now();
    const lag = sent - (start + wave * interval);
    maxLagMs = Math.max(maxLagMs,lag);
    if (lag >= interval) lateWaves++;
    next = Math.max(start + (wave + 1) * interval, sent + interval / 2);
    const batch = await Promise.allSettled(Array.from({ length: 8 }, async (_, account) => {
      const base = account < 4 ? 0 : 4, slot = account-base;
      // Start group two four waves later so accepts overlap cancellations.
      const step = wave - (base ? 4 : 0);
      const phase = step < 0 || step >= (base ? waves-6 : waves) ? -1 : step%6;
      let op, path = ["?q=pilot+card+1","?matches=1","?kind=available&q=pilot","?matches=1&page=2"][(wave+account)%4];
      if (slot===0 && (phase===0 || phase===1)) op = "offer";
      if (slot%2 && (phase===2 || phase===4)) op = phase===2 ? "accepted" : "cancelled";
      if (slot===2 && (phase===3 || phase===5)) path = "/binders/m"+base;
      const target = phase===0 ? base+1 : base+3;
      const r = await request(op ? "" : path, true, account, op && {
        op, target: op==="offer" ? "m"+target : ids.get(account),
      });
      const route = op ?? (path.startsWith("/") ? "detail" : path.includes("matches") ? "match" : "search");
      if (r.overload) return { overload: true, route };
      const conflict = op==="accepted" && r.status===409;
      assert.ok(conflict || r.status===200, route+" "+r.status+" "+r.body.slice(0,100));
      if (op==="offer") ids.set(target, JSON.parse(r.body).id);
      if (!op) {
        assert.doesNotMatch(r.body,/private-|hidden borrower|ownedQuantity|reservedQuantity/);
        const data = JSON.parse(r.body);
        assert.equal(data.event.binderCount,209);
        assert.ok(data.traders.length);
        if (route==="detail") {
          const trader = data.traders[0];
          assert.equal(trader.available,phase===3 ? 3 : 4);
          assert.equal(trader.wanted,4);
          const foil = trader.items.find(x=>x.cardUuid==="card-0");
          if (phase===3) assert.equal(foil,undefined);
          else assert.deepEqual([foil.editionUuid,foil.finish,foil.quantity],["edition-card-0","foil",1]);
        }
      }
      assert.ok([r.rowsRead,r.rowsWritten,r.sqlMs].every(Number.isFinite));
      if (op && !conflict) assert.ok(r.rowsWritten>0);
      else assert.equal(r.rowsWritten,0);
      return { route: conflict ? "conflict" : route, conflict, written:r.rowsWritten, partial:r.partial, ms:r.elapsed, rowsRead:r.rowsRead, sqlMs:r.sqlMs };
    }));
    const rows = batch.filter(x=>x.status==="fulfilled").map(x=>x.value);
    results.push(...rows);
    const overloads = rows.filter(x=>x.overload).length;
    if (overloads) { report(); throw Error("D1 overloads in wave "+wave+": "+overloads); }
    for (const item of batch) if (item.status==="rejected") throw item.reason;
    const attempts = rows.filter(r=>r.route==="accepted" || r.conflict);
    if (attempts.length) {
      assert.equal(attempts.length,2);
      assert.equal(attempts.filter(r=>r.conflict).length,1);
      races++;
    }
    if (rows.some(r=>r.route==="cancelled")) releases++;
    if (wave%15===14) console.log(JSON.stringify({wave,races,releases,requests:results.length}));
    if (wave === waves-1) console.log(JSON.stringify({
      lastDispatchMs:Math.round(sent-start), maxLagMs:Math.round(maxLagMs), lateWaves,
      dispatchRps:8*waves*1000/(sent-start+interval)
    }));
    await wait(Math.max(0,next-performance.now()));
  }
  assert.deepEqual([races,releases],[waves/3-1,waves/3-1]);
  report();
  function report() {
    const seconds = (performance.now()-start)/1000;
    for (const route of ["all",...new Set(results.map(r=>r.route))]) {
      const rows = results.filter(r=>route==="all" || r.route===route);
      const complete = rows.filter(r=>!r.overload && !r.partial);
      const writes = complete.reduce((sum,r)=>sum+r.written,0);
      console.log(JSON.stringify({route, stats:summary(rows,seconds), partial:rows.filter(r=>r.partial).length,
        costs:{...directoryCosts(complete),writes,meanWrites:complete.length ? writes/complete.length : null}}));
    }
  }
}
