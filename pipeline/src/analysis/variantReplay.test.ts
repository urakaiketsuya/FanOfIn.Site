import assert from "node:assert/strict";
import { test } from "node:test";
import { adoption, balancedComparison, expectedBest } from "./variantReplay.js";

function row(player:number, id:number, day="2026-04-01") {
  return {id:String(player),player,day,event:1,season:2,main:new Map([[id,1],[0,1]]),present:new Set([id,0])};
}

test("exact expected maximum over equally sized pilot samples",()=>{
  assert.ok(Math.abs(expectedBest([0,1,.5],2)-2.5/3)<1e-10);
  assert.equal(expectedBest([0,1,.5],3),1);
  assert.throws(()=>expectedBest([1],2));
});

test("joint adoption starts on the final release day",()=>{
  const pool=[row(1,1,"2026-03-31"),row(2,1),row(2,1),row(3,2)];
  pool[1].present.add(2);
  pool[2].present.add(2);
  assert.deepEqual(adoption(pool,[1,2],[{release:null},{release:null},{release:"2026-04-01"}]),
    {release:"2026-04-01",hits:2,n:3,pilots:1,seasons:1});
});

test("balance excludes self and duplicate pilots, checks both windows and respects masks",()=>{
  const source=Array.from({length:20},(_,i)=>row(i,1));
  const others=[row(20,2),row(21,2)];
  assert.equal(balancedComparison(source,others,new Set()).pass,false);
  assert.equal(balancedComparison(source,others,new Set([1,2])).pass,true);
  const sparse=balancedComparison(source,[...others,row(21,2)].map(x=>
    x.player===20?row(20,2,"2026-02-01"):x),new Set([1,2]));
  assert.equal(sparse.windows[0].n,20);
  assert.ok(Math.abs(sparse.windows[0].mean!)<1e-10);
  assert.deepEqual(sparse.windows[1],{n:0,mean:null});
  assert.equal(sparse.pass,false);
  assert.equal(balancedComparison(source,[row(0,1),row(1,1)],new Set()).windows[0].n,18);
});
