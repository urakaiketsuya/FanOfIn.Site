import assert from "node:assert/strict";
import test from "node:test";
import { directoryCosts, sustainedReads, summary } from "./staging/sustained.mjs";

function clock() {
  let time = 0;
  return {
    now: () => time,
    wait: async (ms: number) => { time += ms; },
    report: () => {},
  };
}

test("sustained traffic rotates all routes across eight accounts, with two paced windows and a cooldown", async () => {
  const timer = clock();
  const waves = new Map<number, number[]>();
  await sustainedReads(async (index: number, account: number) => {
    const wave = waves.get(timer.now()) ?? [];
    assert.equal(account, wave.length);
    wave.push(index);
    waves.set(timer.now(), wave);
    return { ms: 500 };
  }, timer);
  assert.equal(timer.now(), 132000);
  assert.equal(waves.size, 90);
  assert.deepEqual([...waves.keys()].slice(28,32), [56000,58000,72000,73000]);
  for (const [time, routes] of waves) {
    const sequence = time < 60000 ? time / 2000 : (time - 72000) / 1000;
    assert.deepEqual(routes, Array.from({ length: 8 }, (_, i) => (sequence + i) % 4));
  }
});

test("stop after three overloaded waves and exclude rejected reads from latency", async () => {
  let reads = 0;
  await assert.rejects(sustainedReads(async (_: number, account: number) => {
    reads++;
    return { ms: 50, overload: account < 2 };
  }, clock()), /overloaded on 6 measured reads/);
  assert.equal(reads, 24);
  assert.deepEqual(summary([{ms:1,overload:true},{ms:100},{ms:200}], 2),
    { seconds:2, requests:3, successes:2, overloads:1, successfulRps:1, median:150, p95:200, max:200 });
});

test("a failed identity check ends the run after the outstanding wave settles", async () => {
  let completed = 0;
  await assert.rejects(sustainedReads(async (_: number, account: number) => {
    if (account === 0) throw new Error("wrong account");
    await Promise.resolve();
    completed++;
    return { ms: 50 };
  }, clock()), /wrong account/);
  assert.equal(completed, 7);
});

test("D1 averages exclude overloads and missing measurements", () => {
  const empty = [{ overload: true }, { rowsRead: 10 }];
  assert.deepEqual(directoryCosts(empty), { samples: 0, meanRowsRead: null, meanSqlMs: null });
  assert.deepEqual(directoryCosts([...empty, { rowsRead: 30, sqlMs: 4 }, { rowsRead: 60, sqlMs: 7 }]),
    { samples: 2, meanRowsRead: 45, meanSqlMs: 5.5 });
});
