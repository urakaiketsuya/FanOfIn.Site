import { setTimeout as sleep } from "node:timers/promises";

export function summary(results, seconds) {
  const times = results.filter(r => !r.overload).map(r => r.ms).sort((a,b) => a-b);
  const n = times.length;
  return { seconds, requests: results.length, successes: n, overloads: results.length - n,
    successfulRps: n / seconds,
    median: n ? (times[Math.floor((n-1)/2)] + times[Math.floor(n/2)]) / 2 : null,
    p95: times[Math.ceil(n * 0.95) - 1] ?? null, max: times.at(-1) ?? null };
}

// Failed requests do not return batch metadata. Never attribute zero cost to them.
export function directoryCosts(results) {
  const measured = results.filter(r => !r.overload && Number.isFinite(r.rowsRead) && Number.isFinite(r.sqlMs));
  const mean = field => measured.length
    ? measured.reduce((sum, r) => sum + r[field], 0) / measured.length : null;
  return { samples: measured.length, meanRowsRead: mean("rowsRead"), meanSqlMs: mean("sqlMs") };
}

// One outstanding read per account. Start the next wave only after all eight
// settle and the pacing interval expires. Never catch up or retry failures.
export async function sustainedReads(measure, { now = () => performance.now(), wait = sleep, report = console.log } = {}) {
  let overloads = 0;
  for (const interval of [2000, 1000]) {
    if (interval === 1000) await wait(12000);
    const start = now(), results = [];
    let overloadedWaves = 0;
    for (let wave = 0; wave < 60000 / interval && now() - start < 60000; wave++) {
      const sent = now();
      const settled = await Promise.allSettled(Array.from({ length: 8 }, (_, account) =>
        measure((account + wave) % 4, account)));
      const batch = settled.map((result, account) => {
        if (result.status === "rejected") throw result.reason;
        return { ...result.value, account };
      });
      results.push(...batch);
      report(JSON.stringify({ interval, wave, batch }));
      if (batch.some(r => r.overload) && ++overloadedWaves >= 3) break;
      await wait(Math.max(0, interval - (now() - sent)));
    }
    const stats = summary(results, (now() - start) / 1000);
    report(JSON.stringify({ interval, overloadedWaves, stats, costs: directoryCosts(results) }));
    overloads += stats.overloads;
    if (overloadedWaves >= 3) break;
  }
  if (overloads) throw new Error("D1 overloaded on " + overloads + " measured reads");
}
