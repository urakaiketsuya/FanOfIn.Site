import assert from "node:assert/strict";
import type { membership } from "../src/analysis/membershipReplay.js";
import type { Report } from "../src/analysis/buildReplay.js";

type Simulation = ReturnType<typeof membership>;
type Case = {number:number;round:string;expected:string;g:{group:string[]}};
const extra = [
  ["1fa7t0z","2wu9wb","bridge"], ["g07pat","obqsu7","strategy"],
  ["1egrq8k","13975v6","merge"], ["2wu9wb","bs2upx","strategy"],
  ["4kaauv","1cmxnkn","merge"], ["12gmu4n","cbqvw4","strategy"],
];

export function membershipReport(report:Report, sim:Simulation, cases:Case[], all:Map<string,number>) {
  const {ledger,totals,merges,bridges,engineChecks,remaining} = sim;
  const names = new Map(totals.map(t=>[t.id,t.name]));
  const changed = ledger.filter(x=>x.from!==x.to);
  const held = ledger.filter(x=>x.reason.includes("hold"));
  const affected = totals.filter(t=>t.before!==t.after);
  const key = (g:string[]) => [...g].sort().join(" ");
  const validation = cases.map(({number,round,expected,g:{group}})=>{
    const local = ledger.filter(x=>group.includes(x.from));
    const decisions = merges.map(m=>m.filter(id=>group.includes(id))).filter(m=>m.length>1)
      .map(m=>m.length===group.length?"all":key(m));
    for (const id of group) {
      if (local.some(x=>x.from===id && x.reason==="split")) decisions.push("split "+id);
      if (local.some(x=>x.from===id && x.reason==="move")) decisions.push("redistribute "+id);
    }
    const actual = decisions.join(", ") || (bridges.some(b=>group.includes(b.center))?"bridge":"keep");
    const pending = local.filter(x=>x.reason.includes("hold")).length;
    const status = round==="new"?"unreviewed":expected!==actual?"differs":pending?"partial":"matches";
    return {number,round,expected,actual,status,pending,group};
  });
  const outside = sim.assessed.filter(e=>!e.internal).map(e=>{
    const expected = extra.find(([a,b])=>key([a,b])===key([e.left,e.right]))?.[2];
    const actual = merges.some(m=>m.includes(e.left)&&m.includes(e.right))?"merge":
      e.decision==="strategy"?"strategy":bridges.some(t=>[e.left,e.right].includes(t.center))?"bridge":"review";
    return {...e,expected,actual};
  });
  const current = report.generatedAt==="2026-12-23T17:07:23.613Z";
  if (current) {
    assert.equal(outside.length,extra.length);
    for (const e of outside) assert.equal(e.actual,e.expected,e.left);
    assert.equal(ledger.length,52851);
    assert.equal(changed.length,3081);
    assert.equal(remaining,341);
    assert.equal(held.length,2);
    assert.deepEqual(["hybrid left","hybrid right","hybrid sword support","hybrid retained","neither hold"].map(reason=>
      ledger.filter(x=>x.reason===reason).length),[28,2,8,14,2]);
    assert.equal(ledger.find(x=>x.deck==="32068:376")?.to,"1dqf0hl");
  }
  if (current || report.generatedAt==="2026-12-06T15:52:20.198Z") {
    for (const [from,to,n] of [["cobs7w","11rtwz6",current?66:65],
        ["1njlh2u","6g51xi",current?27:26]] as const) {
      assert.equal(ledger.filter(x=>x.from===from && x.to===to).length,n);
    }
    const deviations = validation.filter(v=>v.status!=="matches").map(v=>key(v.group)).sort();
    const expected:string[] = [];
    if (current) expected.push("1f7gr44 e0ums8","2wu9wb ecyfx");
    assert.deepEqual(deviations,expected.sort());
  }
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({generatedAt:report.generatedAt,...sim,validation,outside}));
    return;
  }
  if (process.argv.includes("--csv")) {
    console.log("deck_id,before_id,after_id,reason,season_margin,month_margin");
    for (const x of ledger) if (x.reason!=="unchanged")
      console.log([x.deck,x.from,x.to,x.reason,x.full?.toFixed(6),x.month?.toFixed(6)].join(","));
    return;
  }
  const print = console.log;
  print("# Offline membership comparison\n");
  print("Standard through",report.generatedAt.slice(0,10),"·",totals.length,"builds ·",report.pairs.length,"pairs ·",ledger.length,"classified appearances.\n");
  print("The simulation leaves",remaining,"Standard builds.",changed.length,"appearances change IDs.",
    held.length,"uncertain appearances stay at their source. No published IDs change.\n");
  print("The largest Standard member supplies each merged ID. The comparison excludes",
    [...all.values()].reduce((x,y)=>x+y,0)-ledger.length,"other appearances. A zero below means empty in Standard only.\n");
  if (current) print("See the [per-deck decisions](BUILD_MEMBERSHIP.csv) and [method](CALCULATIONS.md#offline-membership-comparison).\n");
  print("## Membership changes\n\n| ID | Current build | Before | After | Excluded | Outgoing transfers |\n|---|---|---:|---:|---:|---|");
  for (const t of affected) {
    const outbound = new Map<string,number>();
    for (const x of changed) if (x.from===t.id) outbound.set(x.to,(outbound.get(x.to)??0)+1);
    print("|",t.id,"|",t.name,"|",t.before,"|",t.after,"|",all.get(t.id)!-t.before,"|",
      [...outbound].map(([id,n])=>n+" → "+id).join(", ")||"—","|");
  }
  print("\n## Review history\n\nAll means combine the whole group. A list of IDs means combine only those members. Partial indicates unresolved lists. Carryovers are repeat cases.\n");
  print("| Group | Cohort | Members | Reviewed | Simulated | Status |\n|---|---|---|---|---|---|");
  for (const v of validation) print("|",v.number,"|",v.round,"|",v.group.join(" "),"|",v.expected,"|",v.actual,"|",v.status,"|");
  print("\n## Additional pairs\n\nCounts give joint adoption in the shared season in left and right order. A support difference alone does not separate builds.\n");
  print("| Left | Right | Reviewed | Simulated | Evidence |\n|---|---|---|---|---|");
  for (const e of outside) print("|",names.get(e.left),e.left,"|",names.get(e.right),e.right,"|",e.expected??"unreviewed","|",e.actual,"|",
    e.signals.map(v=>v.role+" S"+v.season+" "+v.cards.join(" + ")+" "+v.a+"/"+v.n+" vs "+v.b+"/"+v.m).join("<br>")||"No qualifying core","|");
  print("\n## Shared engines and conflicting neighbors\n");
  for (const c of engineChecks) print("-",c.group.join(" "), "—",c.names.join(" + "),c.counts.map(t=>t.join("/")).join(", "),
    "within the candidate group and",c.outside.join("/"),"in other classified lists for this champion.",c.pass?"Eligible for override.":"No override.");
  for (const c of engineChecks) for (const o of c.overlap)
    print("- S"+o.season,"Red Slime + Escape the Wreckage in group order —",o.counts.map(t=>t.join("/")).join(", ")+".");
  for (const b of bridges) print("-",b.center,"links",b.left,"and",b.right,"using",b.a,"versus",b.b,"—",
    b.counts.left,"first only,",b.counts.right,"second only,",b.counts.both,"both,",b.counts.neither,"neither. Hold the center.");
  const formatWindows = (check:Simulation["variants"][number]["check"])=>check.windows.map(w=>
    w.mean===null?"unavailable":(100*w.mean).toFixed(2)+" pp ("+w.n+")").join(" / ");
  if (sim.historical.length || sim.variants.length) {
    print("\n## Historical and variant checks\n");
    print("Margins show mean preference for the source after balancing pilots, by season and within 30 days. Parentheses give eligible appearances.\n");
    for (const h of sim.historical) {
      for (const [i,side] of h.rates.entries()) print("-",[h.left,h.right][i],"—",
        side.map(r=>r.names.join(" + ")+" since "+r.release+" "+r.hits+"/"+r.n).join(", "),
        "—",formatWindows(h.checks[i]));
    }
    for (const v of sim.variants) {
      print("-",v.source,"—",v.core.names.join(" + "),v.core.hits+"/"+v.core.n,
        "and",v.variant.names.join(" + "),v.variant.hits+"/"+v.variant.n,
        "with historical support from",v.anchors.join(", "),"—",formatWindows(v.check));
      print("  -",v.tags.filter(t=>t.packages.length).length,"lists carry at least one secondary package. Counts overlap.");
      for (const t of v.secondary) print("  -",t.names.join(" + "),t.hits+"/"+t.n,
        "across",t.pilots,"pilots and",t.seasons,"seasons.");
    }
  }
  if (sim.supportChecks.length) {
    print("\n## Monthly support among exclusive references\n");
    print("Counts compare source and destination strategies before hybrid assignments. Each month requires five pilots per side. These checks are descriptive.\n");
    for (const c of sim.supportChecks) print("-",c.source,"vs",c.target,"S"+c.season,c.cards.join(" + "),"—",
      c.months.map(m=>m.month+" "+m.counts.map(t=>t.join("/")).join(" vs ")).join(", ") || "No shared month with enough pilots");
  }
  print("\n## Assignment reasons\n");
  const reasons = new Set(ledger.map(x=>x.reason));
  for (const reason of reasons) print("-",reason,"—",ledger.filter(x=>x.reason===reason).length);
}
