import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calibrateResources, resourceCohorts, resourceOutcomes, resourceRanker, resourceTarget, scoreResourceChanges,
  type Card, type TournamentResourceRow } from '@gatcg/shared';

const cards = new Map<string,Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name,c]));
const line = (name: string, quantity = 1) => ({name,quantity});
const deck = { main: [line('Windmill Engineer', 4), line('Fairy Whispers'), line('Healing Aura',55)], material:[line('Spirit of Wind')] };
const strategy = (id:string) => ({id,name:'Same name',championName:'Rai',buildIds:[id,id+'-variant'],
  definingCards:['Windmill Engineer','Fairy Whispers'].map(name => ({name,prevalence:1}))});
const plans = [strategy('one'),strategy('two')];
const row = (i:number):TournamentResourceRow => ({
  deckId: (100+i%3)+':'+i, championName:'Rai', eventDate:'2026-12-01', matches:5, winRate:.6,
  material:new Map([['Spirit of Wind',1]]),
  main:new Map([['Windmill Engineer',4],['Fairy Whispers',1],['Healing Aura',55-i],['Channel the Wind',i]]),
});
const peers = Array.from({length:12},(_,i)=>row(i+1));
const membership = Object.fromEntries(peers.map((r,i)=>[r.deckId,i<6?'one':'two']));
const groups = (rows = peers, build = 'one') => resourceCohorts(deck,'Rai',rows,cards,plans,membership,build);
const metric = 'keyword/Imbue/Windmill Engineer/0|Imbue 2 · 6 other cards';

test('same-name strategies stay distinct and the matched strategy supplies its own median', () => {
  const a = groups();
  assert.deepEqual(a.map(g=>g.id),['one','two']);
  const first = calibrateResources(a,cards,'one').get(metric)!;
  const second = calibrateResources(groups(peers,'two'),cards,'two').get(metric)!;
  const values = a[0].peers.map(p=>resourceOutcomes(p.deck,cards).find(o=>o.id===metric)!.chance).sort((x,y)=>x-y);
  assert.equal(first.target,(values[2]+values[3])/2);
  assert.equal(first.lists,6);
  assert.equal(first.events,3);
  assert.equal(first.strategyId,'one');
  assert.equal(second.strategyId,'two');
  assert.ok(second.target>first.target);
});

test('sparse results never pool unrelated plans, repeats, the current list or off-element records', () => {
  const base = peers.slice(0,4);
  const candidate = peers[4];
  for(const override of [{matches:3},{matches:undefined},{winRate:.59},{championName:'Silvie'},{eventDate:'2023-01-01'},
    {material:new Map([['Spirit of Fire',1]])},{main:base[0].main},{main:new Map(deck.main.map(l=>[l.name,l.quantity]))}]) {
    assert.deepEqual(groups([...base,{...candidate,...override}]),[]);
  }
  assert.deepEqual(groups([...base,...peers.slice(6,10)]),[]);
  assert.deepEqual(groups([...base,{...candidate,deckId:base[0].deckId}]),[]);
  assert.deepEqual(resourceCohorts(deck,'Rai',peers.map((r,i)=>({...r,deckId:'1:'+i})),cards,[],{}),[]);
  assert.ok(resourceCohorts(deck,'Rai',peers,cards,[],{}).length);
});

test('same build wins when supported, then parent strategy, then a separate supported plan per outcome', () => {
  const [a,b] = groups();
  a.peers[5].build='one-variant';
  const direct = calibrateResources([a,b],cards,'one');
  assert.equal(direct.get(metric)?.lists,5);
  a.peers[4].build='one-variant';
  assert.equal(calibrateResources([a,b],cards,'one').get(metric)?.lists,6);
  for (const peer of a.peers.slice(0,2)) peer.deck.main = peer.deck.main.filter(l=>l.name!=='Windmill Engineer');
  assert.equal(calibrateResources([a],cards,'one').has(metric),false);
  assert.equal(calibrateResources([a,b],cards,'one').get(metric)?.strategyId,'two');
});

test('targets affect diagnosis and stay fixed when scoring hypothetical swaps', () => {
  const benchmark = {target:.01,strategy:'Wind',strategyId:'one',lists:7,events:4};
  const ranker = resourceRanker(deck,cards,new Map([[metric,benchmark]]))!;
  assert.ok(!ranker.bottlenecks.some(o=>o.id===metric));
  assert.equal(resourceTarget(ranker.outcomes.find(o=>o.id!==metric)!),.8);
  const before = ranker.outcomes.find(o=>o.id===metric)!;
  const next = {...before, chance:.6,benchmark:undefined};
  assert.equal(scoreResourceChanges([before],[next]).score,0);
  assert.ok(scoreResourceChanges([before],[]).score<0);
  const swap = ranker.compare('Healing Aura',{ ...deck,main:[line('Windmill Engineer',4),line('Fairy Whispers',2),line('Healing Aura',54)] })!;
  assert.equal(swap.changes.find(c=>c.id===metric)?.benchmark,benchmark);
});
