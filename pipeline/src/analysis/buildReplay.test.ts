import assert from "node:assert/strict";
import { test } from "node:test";
import { availableCopies, contrast, partition, replay, packages, type Row, type Report } from "./buildReplay.js";

function lists(n:number, hits:number, season=1): Row[] {
  return Array.from({length:n},(_,i) => ({
    id:String(i), day:"2025-01-01", season, player:i, event:i,
    main:new Map([[1,3]]), present:new Set(i<hits ? [0,1] : [1]),
  }));
}

test("pre-release appearances count neither as hits nor eligible decks", () => {
  const rows = lists(4,4);
  rows[0].day = "2024-01-01";
  rows[1].main.clear();
  const cards = [{name:"a",release:null},{name:"b",release:"2025-01-01"}];
  assert.equal(availableCopies(rows,cards).get(1),2);
  assert.deepEqual(contrast(lists(20,20),lists(20,0),[0,1],"2025-01-02"),[]);
});

test("a material enabler and main payoff separate only within supported seasons", () => {
  const a = lists(20,17), b = lists(20,3);
  assert.equal(contrast(a,b,[0,1],"").length,1);
  assert.deepEqual(contrast(a,lists(20,3,2),[0,1],""),[]);
  assert.deepEqual(contrast(a,b.slice(1),[0,1],""),[]);
  assert.deepEqual(contrast(a,b.map(r => ({...r,player:1})),[0,1],""),[]);
  assert.deepEqual(contrast(a,b.map(r => ({...r,event:1})),[0,1],""),[]);
});

test("mixed lists follow the package direction and abstain outside supported seasons", () => {
  const gaps = contrast(lists(20,0),lists(20,20),[0,1],"");
  const rows = [...lists(40,20),...lists(1,1,2)];
  const votes = partition(rows,[0,1],gaps,"a","b")!;
  assert.equal(votes[0].target,"b");
  assert.equal(votes[20].target,"a");
  assert.equal(votes[40].target,null);
  assert.equal(partition(lists(40,19),[0,1],gaps,"a","b"),null);
});

test("different Spirits alone do not prevent a merge, historical and unsupported pairs stay out", () => {
  const cards = [...new Set(packages.flat())].map(name => ({name,release:null}));
  const rows = new Map([["a",lists(20,0)],["b",lists(20,0)]]);
  const staples = new Map([["a",new Set<number>()],["b",new Set<number>()]]);
  const report = {
    pairs:[{left:"a",right:"b",decision:"merge",contemporary:[1]}],
    builds:[{id:"a",spirits:["Spirit of Fire"]},{id:"b",spirits:["Fragmented Spirit of Fire"]}],
    groups:[["a","b"]],rules:{minSimilarity:0.5},
  } as unknown as Report;
  const run = () => replay(report,rows,cards,staples).groups[0].merges;
  assert.deepEqual(run(),[["a","b"]]);
  report.pairs[0].decision = "historical";
  assert.deepEqual(run(),[]);
  report.pairs[0].decision = "succession";
  report.pairs[0].contemporary = [];
  assert.deepEqual(run(),[]);
});
