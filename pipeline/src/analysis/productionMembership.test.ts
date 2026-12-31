import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { ArchetypeTaxonomyData } from "@gatcg/shared";

const read = (name: string) => readFileSync(new URL("../../../" + name, import.meta.url), "utf8");
const report: { generatedAt: string; candidateDeckIds: Record<string, string[]> } =
  JSON.parse(read("data/analysis/build-consolidation.json"));

test("December 23 publication matches the frozen pre-integration membership and every reviewed decision", {
  skip: report.generatedAt !== "2026-12-23T17:07:23.613Z",
}, () => {
  const taxonomy: ArchetypeTaxonomyData = JSON.parse(read("data/analysis/archetype-taxonomy.json"));
  const expected = new Map<string, string>();
  for (const [build, ids] of Object.entries(report.candidateDeckIds)) for (const id of ids) {
    assert(!expected.has(id));
    expected.set(id, build);
  }
  assert.equal(expected.size, 54050);
  const baseline = [...expected].map(([id, build]) => id + "=" + build).sort().join("\n");
  assert.equal(createHash("sha256").update(baseline).digest("hex"),
    "886b80507dd1519551028e676f141494fa11f673b2ef5e44363701d1498699d6");
  let moved = 0;
  for (const row of read("docs/BUILD_MEMBERSHIP.csv").trim().split("\n").slice(1)) {
    const [id, from, to] = row.split(",");
    assert.equal(expected.get(id), from, id);
    expected.set(id, to);
    if (from !== to) moved++;
  }
  assert.equal(moved, 3081);
  const published = new Set(taxonomy.clusters.map(c => c.id));
  for (const c of taxonomy.clusters) {
    assert.equal(c.deckCount, c.deckIds.length);
    for (const id of c.deckIds) {
      assert.equal(expected.get(id), c.id, id);
      expected.delete(id);
    }
  }
  assert.equal(expected.size, 0);
  for (const id of Object.keys(report.candidateDeckIds)) assert(published.has(taxonomy.aliases[id] ?? id), id);
  const historical = taxonomy.clusters.filter(c => taxonomy.standardSuccessors?.[c.id]);
  assert.equal(historical.length, 8);
  assert.equal(historical.reduce((n,c) => n + c.deckCount, 0), 47);
  assert.equal(published.size - historical.length, 341);
  assert.deepEqual(new Set(taxonomy.standardSuccessors?.vkxs7e), new Set(["4kaauv", "1dqf0hl"]));
  assert.equal(Object.keys(taxonomy.secondaryPackages ?? {}).length, 13);
});
