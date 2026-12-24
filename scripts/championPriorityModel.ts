export interface Observation {
  event: number;
  player: number;
  stratum: string;
  value: number;
  residual: number;
  date: string;
}

function increment(map: Map<number, number>, key: number, value: number) {
  map.set(key, (map.get(key) ?? 0) + value);
}

function informativeGroups(rows: Observation[]) {
  const groups = new Map<string, Observation[]>();
  for (const row of rows) {
    const group = groups.get(row.stratum) ?? [];
    group.push(row);
    groups.set(row.stratum, group);
  }
  return [...groups.values()].filter(g => g.length >= 5 && g.some(r => r.value !== g[0].value));
}

// Limit transfer of the pooled rule weight to line/Spirit combinations with
// actual variation on both sides of the split, even when the season changes.
export function replicatedCohorts(rows: Observation[], cutoff: string) {
  const cohorts = (part: Observation[]) => new Set(informativeGroups(part).map(([row]) =>
    row.stratum.slice(row.stratum.indexOf(':') + 1)));
  const earlier = cohorts(rows.filter(r => r.date < cutoff));
  const later = cohorts(rows.filter(r => r.date >= cutoff));
  return [...earlier].filter(key => later.has(key)).sort();
}

/** Within-stratum slope in match points per within-stratum standard deviation.
 * Discard constant groups. A player or event can contribute many correlated rows. */
export function estimate(rows: Observation[]) {
  const centered: { x: number; y: number; row: Observation }[] = [];
  for (const group of informativeGroups(rows)) {
    const meanX = group.reduce((n, r) => n + r.value, 0) / group.length;
    const meanY = group.reduce((n, r) => n + r.residual, 0) / group.length;
    for (const row of group) centered.push({ x: row.value - meanX, y: row.residual - meanY, row });
  }
  const n = centered.length;
  if (!n) return null;
  const xx = centered.reduce((sum, r) => sum + r.x * r.x, 0);
  const slope = centered.reduce((sum, r) => sum + r.x * r.y, 0) / xx;
  const events = new Map<number, number>(), players = new Map<number, number>();
  let independent = 0;
  for (const { x, y, row } of centered) {
    const score = x * (y - slope * x);
    increment(events, row.event, score);
    increment(players, row.player, score);
    independent += score ** 2;
  }
  const squares = (map: Map<number, number>) => [...map.values()].reduce((s, v) => s + v * v, 0);
  // One entry per event/player intersection. Floor at each single-cluster estimate.
  const a = squares(events), b = squares(players);
  const variance = Math.max(a, b, a + b - independent);
  return {
    entries: n, events: events.size, players: players.size,
    effect: slope * Math.sqrt(xx / n), error: Math.sqrt(variance / (xx * n)),
  };
}

export function calibrate(rows: Observation[], cutoff: string) {
  const earlier = estimate(rows.filter(row => row.date < cutoff));
  const later = estimate(rows.filter(row => row.date >= cutoff));
  const pooled = estimate(rows);
  let weight = 0;
  if (earlier && later && pooled && earlier.entries >= 100 && later.entries >= 50 &&
      [earlier, later].every(x => x.players >= 30 && x.events >= 10 &&
        Math.abs(x.effect) >= Math.max(0.005, x.error) && Math.sign(x.effect) === Math.sign(pooled.effect)) &&
      Math.abs(pooled.effect) >= 2 * pooled.error) {
    // Use the weaker replicated effect, in basis points, only to break ties.
    weight = Math.sign(pooled.effect) * Math.round(10000 * Math.min(Math.abs(earlier.effect), Math.abs(later.effect)));
  }
  return { earlier, later, pooled, weight };
}
