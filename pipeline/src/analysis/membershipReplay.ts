/** Offline only. No dependency from the production classifier or analysis writer. */
import { adoption, balancedComparison } from "./variantReplay.js";
import assert from "node:assert/strict";
import { completeGroups, similarity } from "./consolidation.js";
import { type Report, type Row, type replay } from "./buildReplay.js";

type Replay = ReturnType<typeof replay>;
type Card = {name:string; release:string|null};
type Spec = {role:"strategy"|"support"|"core"; cards:string[]};
const packages: Spec[] = [
  {role:"strategy",cards:["Peppered Chef","Rococo, Explosive Maven","Dire Requiem"]},
  {role:"strategy",cards:["Flickering Cinder","Infernal Manastreak"]},
  {role:"strategy",cards:["Scout the Land","Angelic Channeling","Tricastles of Lucenia"]},
  {role:"strategy",cards:["Eternal Directive","Charged Mannequin"]},
  {role:"strategy",cards:["Cell Vanguard","Manufacture Cell"]},
  {role:"support",cards:["Fatestone of Heaven","Reclaim","Benediction Angel"]},
  {role:"support",cards:["Tune Up","Three of Hearts"]},
  {role:"support",cards:["Gentle Respite","Imperial Countermeasure"]},
  {role:"support",cards:["Gildas, Chronicler of Aesa","Blitz Mage"]},
  {role:"support",cards:["Cremation Ritual","Stalwart Shieldmate"]},
  {role:"support",cards:["Rile the Abyss","Evercurrent Raider"]},
  {role:"core",cards:["Ghosts of Pendragon","Incarnate Majesty","Flared Iridescence"]},
  {role:"core",cards:["Hone by Fire","Rending Flames","Flame Sweep"]},
];
const pairKey = (a:string,b:string) => [a,b].sort().join("/");
const has = (x:Row, ids:number[]) => ids.every(i => x.present.has(i));
const hits = (rows:Row[],ids:number[]) => rows.filter(r => has(r,ids)).length;

export function exceptional(counts: [number,number][], outside: [number,number]) {
  return counts.length >= 2 && counts.every(([n,d]) => d >= 20 && n/d >= .98) &&
    outside[1] >= 100 && outside[0]/outside[1] <= .20;
}

// Test the reviewed extension only after the shared three-card engine
// passes the within-group check. Keep the champion-wide control population.
const slimeCore = ["Limitless Slime","Slime Eruption","Storm Slime"];
const fireSupport = ["Creative Shock","Cremation Ritual"];
const historicalVariant = ["Red Slime","Escape the Wreckage"];

export function continuity(counts:[number,number][], outside:[number,number], overlap:[number,number][]) {
  return counts.length >= 2 && counts.every(([n,d])=>d>=20 && n/d>=.90) &&
    outside[1]>=100 && outside[0]/outside[1]<=.20 &&
    overlap.filter(([n,d])=>d>=20 && n/d>=.50).length>=2;
}

// Only break a tie with positive secondary evidence. Neither missing
// weapons nor a sparse local sample can imply the opposite strategy.
export function swordSupport(x:Row, sides:Row[][], weapons:number[]) {
  const armed = (r:Row)=>weapons.some(id=>r.present.has(id));
  if (!armed(x)) return false;
  return [Infinity,30].every(days=>sides.every((side,i)=>{
    const pool = side.filter(r=>r.season===x.season && r.player!==x.player &&
      Math.abs(Date.parse(r.day)-Date.parse(x.day))<=days*86400000);
    if (new Set(pool.map(r=>r.player)).size<5) return false;
    const rate = pool.filter(armed).length/pool.length;
    return i===0 ? rate>=.60 : rate<=.05;
  }));
}

// Compare support in months where both strategies were played. A missing
// comparison is inconclusive, even if the pooled season shows a large gap.
export function matchedMonths(sides:Row[][], signature:number[]) {
  const months = [...new Set(sides[0].map(x=>x.day.slice(0,7)))].sort();
  return months.flatMap(month=>{
    const pools = sides.map(side=>side.filter(x=>x.day.startsWith(month)));
    if (pools.some(pool=>new Set(pool.map(x=>x.player)).size<5)) return [];
    return [{month,counts:pools.map(pool=>[hits(pool,signature),pool.length])}];
  });
}

export function mixedEvidence(rows:Row[], a:number[], b:number[]) {
  const counts = {left:0,right:0,both:0,neither:0};
  for (const row of rows) {
    const x = has(row,a), y = has(row,b);
    counts[x && y ? "both" : x ? "left" : y ? "right" : "neither"]++;
  }
  return {...counts, mixed:Math.min(counts.left,counts.right) >= Math.max(20,.15*rows.length)};
}

// Mask every competing signature and Spirit. Material cards contribute one
// presence each. Compare against other players, counting each pilot only once.
export function neighborMargin(target:Row, sides:Row[][], mask:Set<number>, days=Infinity) {
  function vector(row:Row) {
    return new Map([...row.present].filter(id=>!mask.has(id)).map(id=>[id,row.main.get(id) ?? 1]));
  }
  const x = vector(target);
  const scores = sides.map(side => {
    const best = new Map<number,number>();
    for (const y of side) {
      if (y.player === target.player || y.season !== target.season ||
          Math.abs(Date.parse(y.day)-Date.parse(target.day)) > days*86400000) continue;
      best.set(y.player,Math.max(best.get(y.player) ?? 0,similarity(x,vector(y))));
    }
    if (best.size < 5) return null;
    return [...best.values()].sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0)/5;
  });
  return scores[0] === null || scores[1] === null ? null : scores[0]-scores[1];
}

export function lean(full:number|null, month:number|null) {
  if (full === null || month === null) return "hold";
  if (Math.min(full,month) > .05) return "left";
  if (Math.max(full,month) < -.05) return "right";
  return "hold";
}

export function membership(report:Report, result:Replay, rows:Map<string,Row[]>, cards:Card[]) {
  const builds = new Map(report.builds.map(b=>[b.id,b]));
  const index = new Map(cards.map((c,i)=>[c.name,i]));
  const ids = (names:string[]) => names.map(n => {
    const id = index.get(n);
    assert.ok(id !== undefined,"Unknown evidence card " + n);
    return id;
  });
  const get = (id:string) => rows.get(id)!;
  const profiles = new Map(report.pairs.map(p=>[pairKey(p.left,p.right),p]));
  const pairList = (names:string[]) => JSON.stringify([...names].sort());
  const eligible = new Map<string,{left:string;right:string;adjusted:number}>();
  const protectedSources = new Set(result.groups.flatMap(g=>[
    ...g.splits.map(s=>s.source),...g.moves.map(m=>m.source),
  ]));
  // Discover common engines from the persistent packages of every pair,
  // including ones that fail similarity or lack a shared supported season.
  const engineChecks = result.groups.flatMap(g=>{
    const cores = g.edges.map(e=>profiles.get(pairKey(e.left,e.right))!.cores);
    const engines = cores[0].filter(c=>c.cards.length>=3 &&
      cores.every(pool=>pool.some(p=>pairList(p.cards)===pairList(c.cards)))).map(c=>c.cards);
    return engines.flatMap(names=>{
      const signature = ids(names);
      const day = signature.map(i=>cards[i].release ?? "").sort().at(-1)!;
      const members = g.group.map(id=>get(id).filter(r=>r.day>=day));
      const counts = members.map((r):[number,number]=>[hits(r,signature),r.length]);
      if (!counts.every(([n,d])=>d >= 20 && n/d >= .98)) return [];
      const peers = report.builds.filter(b=>b.champion===builds.get(g.group[0])!.champion && !g.group.includes(b.id))
        .flatMap(b=>get(b.id)).filter(r=>r.day>=day);
      const outside:[number,number] = [hits(peers,signature),peers.length];
      const checks = [{group:g.group,names,counts,outside,pass:exceptional(counts,outside),
        overlap:[] as {season:number; counts:[number,number][]}[]}];
      if (pairList(names)!==pairList(slimeCore)) return checks;
      const first = builds.get(g.group[0])!;
      if (!g.group.every(id=>{
        const b = builds.get(id)!;
        return b.element==="FIRE" && b.printing===first.printing && pairList(b.path)===pairList(first.path);
      })) return checks;
      const extended = [...names,...fireSupport];
      const joint = ids(extended), variant = ids(historicalVariant);
      const measure = (pool:Row[], cards:number[]):[number,number]=>[hits(pool,cards),pool.length];
      const rates = members.map(pool=>measure(pool,joint));
      const control = measure(peers,joint);
      const overlap = [...new Set(members.flat().map(r=>r.season))].sort((a,b)=>a-b)
        .map(season=>({season,counts:members.map(pool=>measure(pool.filter(r=>r.season===season),variant))}))
        .filter(o=>continuity(rates,control,o.counts));
      checks.push({group:g.group,names:extended,counts:rates,outside:control,pass:overlap.length>0,overlap});
      return checks;
    });
  });
  const evidence = (left:string,right:string) => {
    const p = profiles.get(pairKey(left,right))!;
    return packages.flatMap(spec=>p.contemporary.flatMap(season=>{
      const signature = ids(spec.cards);
      const day = signature.map(i=>cards[i].release ?? "").sort().at(-1)!;
      const [x,y] = [left,right].map(id=>get(id).filter(r=>r.season===season && r.day>=day));
      if ([x,y].some(r=>r.length<20 || new Set(r.map(t=>t.player)).size<5 || new Set(r.map(t=>t.event)).size<3)) return [];
      const a = hits(x,signature), b = hits(y,signature);
      const low = Math.min(a/x.length,b/y.length), high = Math.max(a/x.length,b/y.length);
      if (spec.role==="core" ? low<.85 : high-low<.35 || high<.35) return [];
      return [{...spec,season,a,b,n:x.length,m:y.length}];
    }));
  };
  const mask = new Set(ids(report.builds.flatMap(b=>b.spirits).filter(n=>index.has(n))));
  const spiritMask = new Set([...mask,...cards.flatMap((c,i)=>
    /, Spirit of (Fire|Wind|Water)$/.test(c.name)?[i]:[])]);
  const measure = (pool:Row[],names:string[])=>({names,...adoption(pool,ids(names),cards)});
  const historical = result.pairs.flatMap(e=>{
    const p=profiles.get(pairKey(e.left,e.right))!;
    if (e.prior!=="succession" || e.decision!=="hold" || !p.sameParent ||
        !p.samePath || p.separation.length || e.adjusted<report.rules.minSimilarity) return [];
    const sides=[get(e.left),get(e.right)];
    const rates=sides.map(pool=>[measure(pool,["Shattering Discharge"]),
      measure(pool,["Mnemonic Charm","Tome of Sorcery"])]);
    if (!rates.every(([spell,books])=>spell.n>=20 && spell.hits/spell.n>=.90 &&
        books.n>=20 && books.hits/books.n>=.60 && books.pilots>=5)) return [];
    const checks=sides.map((pool,i)=>balancedComparison(pool,sides[1-i],spiritMask));
    return [{left:e.left,right:e.right,rates,checks,pass:checks.every(c=>c.pass)}];
  });
  const candidates = result.pairs.filter(e=>e.decision==="combine" || result.groups.some(g=>g.edges.includes(e)));
  const assessed = candidates.map(e=>{
    const {left,right,adjusted} = e;
    const internal = result.groups.some(g=>g.group.includes(left) && g.group.includes(right));
    const signals = evidence(left,right);
    const override = historical.some(h=>h.left===left && h.right===right && h.pass) ||
      engineChecks.some(c=>c.pass && c.group.includes(left) && c.group.includes(right));
    const decision = signals.some(s=>s.role==="strategy") ? "strategy" :
      protectedSources.has(left) || protectedSources.has(right) ? "mixed source" :
      e.decision!=="combine" && !(override && ["below","hold"].includes(e.decision)) ? e.decision :
      !internal && !signals.some(s=>s.role==="core") ? "review" : "combine";
    if (decision==="combine") eligible.set(pairKey(left,right),{left,right,adjusted});
    return {left,right,internal,signals,decision};
  });

  // Check even the edges still awaiting review. A candidate can resemble two
  // incompatible builds while containing substantial exclusive subsets of each.
  const bridges = [];
  const blocked = new Set<string>();
  for (const center of rows.keys()) {
    const adjacent = assessed.filter(e=>["combine","review"].includes(e.decision) &&
      [e.left,e.right].includes(center)).map(e=>e.left===center?e.right:e.left);
    for (const [i,left] of adjacent.entries()) for (const right of adjacent.slice(i+1)) {
      const outer = profiles.get(pairKey(left,right))!;
      for (const a of outer.separation.filter(p=>p.build===left)) {
        for (const b of outer.separation.filter(p=>p.build===right)) {
          const seasons = a.seasons.filter(s=>b.seasons.includes(s));
          const pool = get(center).filter(r=>seasons.includes(r.season));
          const counts = mixedEvidence(pool,ids(a.packageName.split(" + ")),ids(b.packageName.split(" + ")));
          if (!counts.mixed) continue;
          blocked.add(center);
          bridges.push({center,left,right,seasons,a:a.packageName,b:b.packageName,counts});
        }
      }
    }
  }
  const merges = completeGroups([...eligible.values()].filter(e=>!blocked.has(e.left)&&!blocked.has(e.right)));
  // A new variant must independently qualify against a complete reviewed
  // family. Never use an attachment to qualify another build.
  const grouped = new Set(merges.flat());
  const variants = engineChecks.flatMap(engine=>{
    if (!engine.overlap.length) return [];
    const group=merges.find(m=>pairList(m)===pairList(engine.group));
    if (!group) return [];
    const family=group.flatMap(get);
    return report.builds.flatMap(b=>{
      if (b.confidence!=="emerging" || grouped.has(b.id) || blocked.has(b.id) ||
          protectedSources.has(b.id) || b.element!=="FIRE" || !group.every(id=>{
            const p=profiles.get(pairKey(id,b.id));
            return p?.sameParent && p.samePath && p.decision==="insufficient" &&
              !p.separation.length && p.adjusted>=report.rules.minSimilarity;
          })) return [];
      const pool=get(b.id);
      const core=measure(pool,engine.names);
      const variant=measure(pool,["Red Slime","Forest Cake"]);
      const seasons=new Set(pool.map(x=>x.season));
      const anchors=group.filter(id=>{
        const a=measure(get(id).filter(x=>seasons.has(x.season)),variant.names);
        return a.n>=20 && a.hits/a.n>=.80;
      });
      if (core.n<20 || core.hits/core.n<.90 || core.pilots<5 || core.seasons<2 ||
          variant.n<20 || variant.hits/variant.n<.80 || !anchors.length) return [];
      const secondary=[["Slime King","Verdant Slime"],["Vampiric Slime","Twilight Slime"],
        ["Slime King","Convoking Slime"]].map(names=>measure(pool,names));
      const tags=pool.map(x=>({deck:x.id,packages:secondary.filter(s=>has(x,ids(s.names))).map(s=>s.names)}));
      const check=balancedComparison(pool,family,spiritMask);
      return [{source:b.id,family:[...group],anchors,core,variant,secondary,tags,check}];
    });
  });
  for (const v of variants) {
    const candidates=variants.filter(t=>t.check.pass && t.source===v.source);
    const group=merges.find(m=>pairList(m)===pairList(v.family));
    if (v.check.pass && candidates.length===1 && group &&
        variants.filter(t=>t.check.pass && pairList(t.family)===pairList(v.family)).length===1)
      group.push(v.source);
  }
  const target = new Map<string,string>();
  for (const group of merges) {
    group.sort((a,b)=>get(b).length-get(a).length || a.localeCompare(b));
    for (const id of group.slice(1)) target.set(id,group[0]);
  }
  const changes = new Map<string,{to:string;reason:string;full?:number|null;month?:number|null}>();
  const record = (row:Row,to:string,reason:string,full?:number|null,month?:number|null) => {
    assert.ok(!changes.has(row.id),"Conflicting assignments for "+row.id);
    changes.set(row.id,{to:target.get(to) ?? to,reason,full,month});
  };
  const supportChecks = [];
  for (const g of result.groups) {
    for (const s of g.splits) {
      const signature = ids(s.names);
      const voted = new Map(s.assignments.map(v=>[v.deck,v.target]));
      for (const x of get(s.source)) {
        const destination = voted.get(x.id);
        if (destination) { record(x,destination,"split"); continue; }
        // A missing second anchor is not negative evidence. Require positive
        // signature, dominant adoption and a masked comparison within the anchor.
        const matches = [s.left,s.right].filter(id=>{
          const pool = get(id).filter(y=>y.season===x.season);
          return pool.length>=20 && hits(pool,signature)/pool.length>=.95;
        });
        if (matches.length===1 && has(x,signature)) {
          const pool = get(matches[0]);
          const margin = neighborMargin(x,[pool.filter(y=>has(y,signature)),pool.filter(y=>!has(y,signature))],
            new Set([...mask,...signature]));
          if (margin!==null && margin>.05) { record(x,matches[0],"positive signature",margin); continue; }
        }
        record(x,s.source,"hold split");
      }
    }
    for (const m of g.moves) {
      const other = ids(m.other), own = ids(m.own);
      const weapons = m.own.includes("Spirit Blade: Ensoul") && m.other.includes("Spirit Blade: Ascension")
        ? ids(["Carnwennan, Shrouded Edge","Arondight, Azure Blade"]) : [];
      const excluded = new Set([...mask,...own,...other]);
      const votes = new Map(m.votes.map(v=>[v.deck,v.action]));
      const sides = [get(m.source).filter(x=>votes.get(x.id)==="retain"),
        [...get(m.source).filter(x=>votes.get(x.id)==="move"),
          ...get(m.target).filter(x=>has(x,other)&&!has(x,own))]];
      for (const spec of packages.filter(p=>p.role==="support")) {
        const signature = ids(spec.cards);
        for (const season of new Set(sides[0].map(x=>x.season))) {
          const pools = sides.map(side=>side.filter(x=>x.season===season));
          if (!pools.some(pool=>hits(pool,signature)>=20)) continue;
          const months = matchedMonths(pools,signature);
          supportChecks.push({source:m.source,target:m.target,season,cards:spec.cards,months});
        }
      }
      for (const x of get(m.source)) {
        const action = votes.get(x.id)!;
        if (action==="move" || action==="retain") {
          record(x,action==="move"?m.target:m.source,action); continue;
        }
        const full = neighborMargin(x,sides,excluded), month = neighborMargin(x,sides,excluded,30);
        const vote = action==="hybrid" ? lean(full,month) : "hold";
        if (action==="hybrid" && vote==="hold" && swordSupport(x,sides,weapons)) {
          record(x,m.source,"hybrid sword support",full,month);
          continue;
        }
        if (action==="hybrid" && vote==="hold" && full!==null && month!==null) {
          record(x,m.source,"hybrid retained",full,month);
          continue;
        }
        record(x,vote==="right"?m.target:m.source,action+" "+vote,full,month);
      }
    }
  }
  const seen = new Set<string>();
  const ledger = [...rows].flatMap(([from,lists])=>lists.map(x=>{
    assert.ok(!seen.has(x.id),"Duplicate input "+x.id);
    seen.add(x.id);
    const change = changes.get(x.id);
    const to = change?.to ?? target.get(from) ?? from;
    assert.ok(builds.has(to) && !target.has(to) && builds.get(to)!.champion===builds.get(from)!.champion);
    return {deck:x.id,from,to,reason:change?.reason ?? (from===to?"unchanged":"merge"),
      full:change?.full,month:change?.month};
  }));
  const counts = new Map<string,number>();
  for (const x of ledger) counts.set(x.to,(counts.get(x.to) ?? 0)+1);
  const totals = report.builds.map(b=>({id:b.id,name:b.name,before:get(b.id).length,after:counts.get(b.id) ?? 0}));
  assert.equal(totals.reduce((n,x)=>n+x.after,0),ledger.length);
  return {ledger,totals,historical,variants,supportChecks,merges,bridges,engineChecks,assessed,remaining:counts.size};
}
