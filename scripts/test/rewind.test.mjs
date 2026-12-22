import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Run after npm run prebuild --workspace=app
const read = (file) =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../app/public/rewind-data/" + file + ".json",
        import.meta.url,
      ),
    ),
  );
const { names, years, judgeYears } = read("index");
for (const [year, ids] of Object.entries(years)) {
  test(year + " recap coverage, match totals and tied attendance ranks", () => {
    const shards = new Map();
    const ranks = new Map();
    const previousShards = new Map();
    const judges = new Set(judgeYears[year]);
    for (const id of ids) {
      assert.ok(names[id]);
      const key = id % 64;
      if (!shards.has(key)) shards.set(key, read(year + "-" + key));
      const r = shards.get(key)[id];
      assert.equal(!!r.judging, judges.has(id));
      if (r.judging) {
        const j = r.judging;
        assert.ok(j.days > 0 && j.days <= j.events);
        assert.ok(j.entries >= j.largest.size && j.largest.size >= 0);
        if (j.host) assert.ok(j.host[1] <= j.events);
      }
      if (!r.events) {
        assert.ok(r.judging && !r.rank && !r.previous && !r.twin);
        continue;
      }
      if (years[year - 1] && !previousShards.has(key))
        previousShards.set(key, read((year - 1) + "-" + key));
      const last = previousShards.get(key)?.[id];
      assert.equal(!!r.previous, !!last?.events);
      if (last?.events) {
        assert.equal(Number(r.previous.year), Number(year) - 1);
        for (const field of ["events", "w", "l", "d"])
          assert.equal(r.previous[field], last[field]);
      }
      if (r.matchups) {
        const [best, worst] = r.matchups;
        assert.ok(best.rate > worst.rate && best.name !== worst.name);
        for (const m of r.matchups) {
          assert.ok(m.total >= 3 && m.total === m.w + m.l + m.d);
          assert.equal(m.rate, m.w / m.total);
        }
      }
      if (r.rare) {
        assert.ok(r.rare.decks >= r.rare.count && r.rare.count <= r.lists);
        assert.ok(r.rare.decks / r.rare.lists < 0.1);
        assert.ok(!r.unusual.includes(r.rare.name));
      }
      if (r.twin) {
        const key = r.twin.id % 64;
        if (!shards.has(key)) shards.set(key, read(year + "-" + key));
        const peer = shards.get(key)[r.twin.id];
        assert.notEqual(id, r.twin.id);
        assert.ok(r.twin.similarity >= 0 && r.twin.similarity <= 100);
        assert.ok(r.twin.champions.every(c => r.roster.includes(c) && peer.roster.includes(c)));
        for (const field of ["w", "l", "d"]) assert.equal(r.twin[field], peer[field]);
        const meeting = r.twin.meetings;
        if (meeting) assert.equal(meeting.n, meeting.w + meeting.d + meeting.l);
        assert.equal(r.twin.name, names[r.twin.id]);
        assert.equal(peer.champion[0], r.champion[0]);
        assert.equal(r.twin.events, peer.events);
        assert.equal(r.twin.shared, r.roster.filter(c => peer.roster.includes(c)).length);
      }
      assert.ok(r.events > 0 && r.streak <= r.w && r.lists <= r.events);
      assert.ok(!r.champion || r.champion[1] <= r.events);
      assert.ok(!r.signature || r.signature[1] <= r.lists);
      assert.ok(
        !r.rival ||
          (r.rival.n >= 2 && r.rival.n === r.rival.w + r.rival.l + r.rival.d),
      );
      assert.ok(r.badges.length >= 1 && r.badges.length <= 4);
      if (ranks.has(r.events)) assert.equal(r.rank, ranks.get(r.events));
      ranks.set(r.events, r.rank);
    }
    let previous = 0;
    for (const [, rank] of [...ranks].sort(([a], [b]) => b - a)) {
      assert.ok(rank >= previous && rank <= 100);
      previous = rank;
    }
    assert.equal(previous, 100);
  });
}

test("judging totals match completed assignments across all formats", () => {
  const source = file => JSON.parse(readFileSync(new URL("../../data/omnidex/" + file + ".json", import.meta.url)));
  const { events, generatedAt } = source("index");
  const byId = new Map(events.filter(e => e.status === "complete" && e.date <= generatedAt).map(e => [e.id, e]));
  const shards = new Map();
  for (const {id,eventIds} of source("judges").judges) {
    const dates = [...new Set(eventIds)].map(key => byId.get(key)).filter(Boolean);
    for (const [year, rows] of Object.entries(Object.groupBy(dates, e => e.date.slice(0,4)))) {
      assert.ok(judgeYears[year].includes(id) && years[year].includes(id));
      const key = year + "-" + id % 64;
      if (!shards.has(key)) shards.set(key,read(key));
      const j = shards.get(key)[id].judging;
      assert.equal(j.events, rows.length);
      assert.equal(j.entries, rows.reduce((n,e) => n + e.playerCount, 0));
      assert.equal(j.largest.size, Math.max(...rows.map(e => e.playerCount)));
      assert.equal(j.days, new Set(rows.map(e => e.date.slice(0,10))).size);
    }
  }
});
