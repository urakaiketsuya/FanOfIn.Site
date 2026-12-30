import assert from "node:assert/strict";
import { test } from "node:test";
import { exceptional, lean, mixedEvidence, neighborMargin } from "./membershipReplay.js";
import type { Row } from "./buildReplay.js";

function list(player:number, cards:number[], day="2026-02-10"):Row {
  return {id:"1:"+player,player,day,event:1,season:3,main:new Map(cards.map(c=>[c,1])),present:new Set(cards)};
}

test("an engine must be near universal in every member and uncommon outside",()=>{
  assert.ok(exceptional([[98,100],[20,20]],[20,100]));
  assert.ok(!exceptional([[99,100],[19,20]],[1,100]));
  assert.ok(!exceptional([[99,100],[20,20]],[1,99]));
  assert.ok(!exceptional([[293,294],[88,88],[892,892],[68,68]],[1993,2309]));
});

test("a bridge needs exclusive members of both packages, not just hybrids",()=>{
  const rows = Array.from({length:40},(_,i)=>list(i,i<20?[1,2]:[1,3]));
  const result = mixedEvidence([...rows,list(41,[1,2,3]),list(42,[1])],[1,2],[1,3]);
  assert.deepEqual(result,{left:20,right:20,both:1,neither:1,mixed:true});
  assert.equal(mixedEvidence(rows.slice(1),[1,2],[1,3]).mixed,false);
});

test("masking, player exclusion, season and time restrictions apply before voting",()=>{
  const a = Array.from({length:5},(_,i)=>list(i,[1,2]));
  const b = a.map(x=>list(x.player,[1,3]));
  const t = list(6,[1,2]);
  assert.equal(neighborMargin(t,[a,b],new Set([2,3])),0);
  assert.equal(neighborMargin(t,[a,b],new Set([1])),1);
  assert.equal(neighborMargin(a[0],[a,b],new Set()),null);
  assert.equal(neighborMargin(t,[a,[...b.slice(1),b[1]]],new Set()),null);
  assert.equal(neighborMargin(t,[a,[...b.slice(1),{...b[0],season:2}]],new Set()),null);
  assert.equal(neighborMargin(t,[a,[...b.slice(1),list(0,[1,3],"2025-12-01")]],new Set(),30),null);
  assert.equal(lean(.06,.07),"left");
  assert.equal(lean(-.06,-.07),"right");
  assert.equal(lean(.05,.2),"hold");
  assert.equal(lean(.1,-.1),"hold");
  assert.equal(lean(null,.2),"hold");
});
