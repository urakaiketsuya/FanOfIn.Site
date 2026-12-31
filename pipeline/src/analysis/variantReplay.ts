import type { Row } from "./buildReplay.js";
import { similarity } from "./consolidation.js";

// Expected maximum of a uniform sample without replacement. At rank i,
// conditional on skipping all better players, k of N-i slots are drawn.
export function expectedBest(scores:number[], k:number) {
  if (k<1 || k>scores.length) throw new RangeError("Invalid pilot count");
  let remaining=1, mean=0;
  for (const [i,score] of [...scores].sort((a,b)=>b-a).entries()) {
    const prob=k/(scores.length-i);
    mean+=remaining*prob*score;
    if (prob===1) break;
    remaining*=1-prob;
  }
  return mean;
}

export function balancedComparison(targets:Row[], other:Row[], mask:Set<number>) {
  const vectors=new Map([...targets,...other].map(x=>[x,new Map([...x.present]
    .filter(id=>!mask.has(id)).map(id=>[id,x.main.get(id)??1]))]));
  const windows=[Infinity,30].map(days=>{
    const margins:number[]=[];
    for (const x of targets) {
      if (!vectors.get(x)!.size) continue;
      const scores=[targets,other].map(pool=>{
        const best=new Map<number,number>();
        for (const y of pool) {
          if (!vectors.get(y)!.size || x.player===y.player || x.season!==y.season ||
              Math.abs(Date.parse(x.day)-Date.parse(y.day))>days*86400000) continue;
          const score=similarity(vectors.get(x)!,vectors.get(y)!);
          best.set(y.player,Math.max(score,best.get(y.player)??0));
        }
        return [...best.values()];
      });
      const k=Math.min(scores[0].length,scores[1].length);
      if (k>=2) margins.push(expectedBest(scores[0],k)-expectedBest(scores[1],k));
    }
    return {n:margins.length,mean:margins.length?margins.reduce((a,b)=>a+b,0)/margins.length:null};
  });
  return {windows,pass:windows.every(w=>w.n>=20 && w.mean!==null && w.mean<=.05)};
}

export function adoption(pool:Row[], ids:number[], cards:{release:string|null}[]) {
  const release=ids.map(id=>cards[id]?.release??"").sort().at(-1)!;
  const eligible=pool.filter(x=>x.day>=release);
  const hits=eligible.filter(x=>ids.every(id=>x.present.has(id)));
  return {release,hits:hits.length,n:eligible.length,pilots:new Set(hits.map(x=>x.player)).size,
    seasons:new Set(hits.map(x=>x.season)).size};
}
