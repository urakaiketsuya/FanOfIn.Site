import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareCalculatorImpact, resourceRanker, scoreResourceChanges, type Card } from '@gatcg/shared';
import { sameElementReferences, suggestReportSwaps } from '../src/features/deck-analysis/reportModel';
import type { DeckWorkspace } from '../src/features/deckbuilder/persistence/deckWorkspace';

const cards = new Map<string,Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name,c]));
const line = (name: string, quantity = 1) => ({ name, quantity });
const deck: DeckWorkspace = { version:1, source:'analysis', sourceLabel:null, title:'Wind', updatedAt:'', format:'STANDARD',
  championName:null, spiritName:'Spirit of Wind', main:[line('Windmill Engineer',4),line('Fairy Whispers'),line('Healing Aura',55)],
  material:[line('Spirit of Wind')], sideboard:[], maybeboard:[] };
const ref = { deckId:'1:p', spiritName:deck.spiritName, eventDate:'2026-12-01', winRate:.5, main:new Map([['Windmill Engineer',4],['Fairy Whispers',2],['Healing Aura',54]]), material:new Map([['Spirit of Wind',1]]), sideboard:new Map<string,number>(), similarity:.9 };
const outcome = (id: string, chance: number, family=id) => ({ id, chance, family, label:id });

test('a large gain with a larger loss loses to a smaller balanced gain', () => {
  const base = [outcome('Imbue',.5),outcome('Prepare',.6)];
  const balanced = scoreResourceChanges(base,[outcome('Imbue',.55),outcome('Prepare',.62)]);
  const risky = scoreResourceChanges(base,[outcome('Imbue',.7),outcome('Prepare',.35)]);
  assert.ok(balanced.score > 0 && risky.score < 0);
  assert.equal(risky.changes.at(-1)?.id,'Prepare');
  assert.equal(scoreResourceChanges(base,[...base,outcome('new',1)]).score,0);
  assert.ok(scoreResourceChanges(base,[base[0]]).score < 0);
});

test('families have equal influence, gains stop at target, losses always count', () => {
  const a = [outcome('a',.7),outcome('b',.95)];
  const b = [outcome('a',1),outcome('b',.85)];
  assert.ok(Math.abs(scoreResourceChanges(a,b).score) < 1e-9);
  assert.ok(Math.abs(scoreResourceChanges([...a,outcome('duplicate',.7,'a')],[...b,outcome('duplicate',1,'a')]).score) < 1e-9);
  assert.equal(scoreResourceChanges([outcome('a',.9)],[outcome('a',1)]).score,0);
});

test('balanced suggestions use real keyword probabilities, preserve the draft and enforce locks', () => {
  const original = JSON.stringify(deck);
  const get = (locks = new Set<string>()) => suggestReportSwaps(deck,[ref],cards,'balanced',locks,'');
  const top = get()[0];
  assert.equal(top.add,'Fairy Whispers');
  assert.equal(top.cut,'Healing Aura');
  assert.deepEqual(top.tradeoffs?.map(c => c.family),['keyword/Glimpse','keyword/Imbue']);
  const target = { ...deck, main:[...ref.main].map(([name,n]) => line(name,n)) };
  const preview = compareCalculatorImpact(deck,target,cards);
  for (const change of top.tradeoffs!) {
    const metric = preview.changes.flatMap(g => g.metrics.map(m => ({ ...m,id:g.id+'|'+m.label }))).find(m => m.id === change.id)!;
    assert.equal(change.chance,metric.before);
    assert.equal(change.after,metric.after);
  }
  assert.deepEqual(get(new Set([top.add])),[]);
  assert.deepEqual(get(new Set([top.cut])),[]);
  assert.equal(JSON.stringify(deck),original);
});

test('same-champion fallback still requires matching elements and recent lists', () => {
  assert.deepEqual(sameElementReferences(deck,[ref,{...ref,deckId:'old',eventDate:'2020-01-01'},
    {...ref,deckId:'fire',material:new Map([['Spirit of Fire',1]])}],cards).map(r => r.deckId),[ref.deckId]);
});

test('compile bottleneck and keyword support coexist and unknown cards block diagnosis', () => {
  const mixed = {...deck,material:[line('Beatrice, Program Architect')],main:[...deck.main,line('Protocol/BLITZ')]};
  const ranker = resourceRanker(mixed,cards)!;
  assert.ok(ranker.bottlenecks.some(r => r.label.includes('2+ Programs')));
  assert.ok(ranker.bottlenecks.some(r => r.label.includes('Imbue')));
  assert.ok(ranker.bottlenecks.every((r,i,a) => r.chance < .8 && (!i || a[i-1].chance <= r.chance)));
  assert.equal(resourceRanker({...deck,main:[line('unknown')]},cards),null);
});
