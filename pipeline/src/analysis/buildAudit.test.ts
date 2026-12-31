import test from "node:test";
import assert from "node:assert/strict";
import { auditBuilds, auditSummary } from "./buildAudit.js";

function scenario() {
  const rai = ["11rtwz6", "cobs7w"];
  const silvie = ["6g51xi", "1du7lgw", "4l6gz0", "pqxw54", "1njlh2u"];
  const check = (n: number) => ({ pass: true, windows: [{ n: 40, mean: 0.03 }, { n, mean: 0.02 }] });
  const before = { aliases: { retired: rai[0] }, secondaryPackages: { variant: [["A","B"]] },
    clusters: [{ id: rai[0], deckIds: ["existing"] }, { id: silvie[0], deckIds: ["variant"] }] };
  const after = structuredClone(before);
  after.clusters[0].deckIds.push("new");
  after.clusters.push({ id: rai[1], deckIds: ["excluded"] });
  const candidates = [{ id: rai[1], deckIds: ["existing","excluded","new"] }, { id: silvie[4], deckIds: ["variant"] }];
  const replay = {
    merges: [rai, silvie],
    ledger: [{ deck: "existing", from: rai[1], to: rai[0] }, { deck: "new", from: rai[1], to: rai[0] },
      { deck: "variant", from: silvie[4], to: silvie[0] }],
    historical: [{ left: rai[1], right: rai[0], checks: [check(21), check(47)] }],
    variants: [{ source: silvie[4], family: silvie.slice(0,4), check: check(20) }],
  };
  return { before, after, candidates, replay };
}

test("new classifications and existing replay transfers do not signal drift", () => {
  const { before, after, candidates, replay } = scenario();
  const result = auditBuilds(before, after, candidates, replay);
  assert.equal(result.status, "clear");
  assert.deepEqual(result.counts, { builds: 2, standard: 3, excluded: 1, transfers: 3, added: 2, reassigned: 0, removed: 0 });
  assert.deepEqual(result.monitors.map(m => m.minimum30Days), [21,20]);
  assert.match(auditSummary(result), /Fire Silvie.*20/);
});

test("legitimate replay can still change past memberships, links and tags", () => {
  const { before, after, candidates, replay } = scenario();
  before.clusters[0].deckIds = ["gone"];
  before.clusters[1].deckIds.push("existing");
  const result = auditBuilds(before, { ...after, aliases: {}, secondaryPackages: {} }, candidates, replay);
  assert.equal(result.status, "review");
  assert.equal(result.counts.removed, 1);
  assert.equal(result.counts.reassigned, 1);
  assert.deepEqual(result.lostRoutes, ["retired"]);
  assert.deepEqual(result.lostTags, [{ deck: "variant", cards: "A + B" }]);
});

test("duplicate, missing, extra, wrong Standard and moved excluded appearances fail publication", () => {
  const { before, after, candidates, replay } = scenario();
  after.clusters[0].deckIds = ["existing","existing","extra","excluded"];
  after.clusters[1].deckIds = [];
  after.clusters[2].deckIds = ["variant"];
  const result = auditBuilds(before, after, candidates, replay);
  assert.equal(result.status, "failed");
  for (const id of ["existing","new","variant","excluded","extra"]) assert(result.errors.some(e => e.includes(id)));
});

test("missing evidence, a broken family and weaker balanced comparisons surface for review", () => {
  const { before, after, candidates, replay } = scenario();
  replay.historical = [];
  replay.merges.pop();
  replay.variants[0].check = { pass: false, windows: [{n: 25, mean: .06}, {n: 19, mean: .01}] };
  const result = auditBuilds(before, after, candidates, replay, [{name:"Fire Silvie",minimum30Days:23,worstMargin:.02}]);
  assert.equal(result.status, "review");
  assert.equal(result.monitors[0].minimum30Days, null);
  assert.equal(result.monitors[1].worstMargin, .06);
  assert.match(auditSummary(result), /unavailable/);
  assert.match(auditSummary(result), /declined/);
  assert.match(auditSummary(result), /no longer consolidated/);
  assert.match(auditSummary(result), /comparison failed/);
});
