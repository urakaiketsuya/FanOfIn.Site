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
const { names, years } = read("index");
for (const [year, ids] of Object.entries(years)) {
  test(year + " recap coverage, match totals and tied attendance ranks", () => {
    const shards = new Map();
    const ranks = new Map();
    for (const id of ids) {
      assert.ok(names[id]);
      const key = id % 64;
      if (!shards.has(key)) shards.set(key, read(year + "-" + key));
      const r = shards.get(key)[id];
      if (r.twin) {
        const key = r.twin.id % 64;
        if (!shards.has(key)) shards.set(key, read(year + "-" + key));
        const peer = shards.get(key)[r.twin.id];
        assert.notEqual(id, r.twin.id);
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
