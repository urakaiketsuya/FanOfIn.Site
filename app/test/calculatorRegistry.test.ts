import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { calculatorRegistry, championCalculators, counterProfiles, type Card } from '@gatcg/shared';

const cards = JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards as Card[];
const catalog = new Map(cards.map(c => [c.name, c]));
const line = (name: string) => ({ name, quantity: 1 });
function registry(main: string[], material: string[] = [], song: string[] = []) {
  const result = calculatorRegistry({ main: main.map(line), material: material.map(line), song: song.map(line) }, catalog);
  assert.deepEqual(result.missing, []);
  assert.equal(new Set(result.calculators.map(e => e.id)).size, result.calculators.length);
  return result;
}

test('keyword support depends on the actual Main pool, independently of champion selection', () => {
  const main = ['Windmill Engineer', 'Fairy Whispers', 'Windmill Engineer', 'Fireball'];
  for (const material of [[], ['Beatrice, Program Architect'], ['Diao Chan, Enchantress']]) {
    const { calculators, byCard } = registry(main, material);
    const imbue = calculators.find(c => c.title === 'Imbue');
    assert.ok(imbue?.engine === 'keyword');
    assert.equal(imbue.source.size, 3);
    assert.deepEqual(imbue.cards.filter(c => c.name === main[0]).map(c => [c.role, c.quantity]), [['trigger', 2], ['support', 1]]);
    assert.ok(byCard.get(main[1])?.has(imbue.id));
    assert.ok(!byCard.get('Fireball')?.has(imbue.id));
    assert.ok(calculators.some(e => e.title === 'Glimpse'));
    assert.equal(calculators.some(e => e.id.startsWith('champion/')), !!material.length);
  }
  assert.ok(!registry(['Fairy Whispers', 'Fireball']).calculators.some(c => c.title === 'Imbue'));
  assert.deepEqual(registry([main[0]]).calculators.find(c => c.title === 'Imbue')?.cards.map(l => l.role), ['trigger']);
});

test('independent dependencies retain unsupported consumers and Material weapons', () => {
  const { calculators } = registry(['Slice and Dice', 'Uncover the Plot', 'Fireball', 'Mnemonic Charm',
    'Scalding Aethercharge', 'Focusing Round'], ['Radiant Vega']);
  const find = (title: string) => calculators.find(c => c.title === title)!.cards;
  assert.ok(find('Prepare 3').some(c => c.role === 'source' && c.name === 'Uncover the Plot'));
  assert.ok(find('Empower').some(c => c.role === 'payoff' && c.name === 'Fireball'));
  assert.ok(find('Load · Aetherwing').some(c => c.section === 'material' && c.role === 'support'));
  assert.ok(!find('Load · Gun').some(c => c.role === 'support'));
});

test('champion entries share forecast gates, including separate Song costs and selected Material sources', () => {
  const { calculators, byCard } = registry(['Protocol/BLITZ', 'CPU Bot', 'Firebloom Flourish', 'Remnant of Will', 'Surging Allegro'],
    ['Beatrice, Program Architect', 'Diao Chan, Enchantress', 'Alice, Distorted Queen', 'Guo Jia, Chosen Disciple',
      'Fabled Ruby Fatestone', 'Fabled Sapphire Fatestone', 'Casella, Volant Songstress'], ['Chromatic']);
  assert.ok(byCard.get('Firebloom Flourish')?.has('champion/glimmer'));
  assert.ok(byCard.get('Remnant of Will')?.has('champion/haunt'));
  assert.ok(byCard.get('Fabled Ruby Fatestone')?.has('champion/guo-jia-quest'));
  assert.ok(!byCard.get('Fabled Sapphire Fatestone')?.has('champion/guo-jia-quest'));
  assert.ok(calculators.find(e => e.id === 'champion/casella-aria')?.cards.some(c => c.section === 'song' && c.role === 'consumer'));
  assert.ok(calculators.find(e => e.id === 'champion/beatrice-compile')?.cards.some(c => c.pool === 'Program'));
  assert.ok(byCard.get('CPU Bot')?.has('champion/beatrice-compile'));
});

test('each catalog champion activates the same profiles and sources as the forecast engine', () => {
  const main = ['Fireball', 'CPU Bot', 'Protocol/BLITZ', 'Unforgotten Will', 'Accepted Contract', 'Fairy Whispers'].map(line);
  const ids = new Set<string>();
  for (const c of cards.filter(c => c.types.includes('CHAMPION'))) {
    const deck = { main, material: [line(c.name), line('Spirit of Water')] };
    const actual = championCalculators(deck, catalog).filter(e => e.engine === 'profile');
    const expected = counterProfiles(deck, catalog);
    assert.deepEqual(actual.map(e => e.profile.id), expected.map(p => p.id));
    for (const entry of actual) {
      ids.add(entry.id);
      const expectedNames = main.filter(l => {
        const score = entry.profile.source(catalog.get(l.name)!);
        return score && entry.profile.showSource?.(score) !== false;
      }).map(l => l.name);
      assert.deepEqual([...new Set(entry.cards.filter(l => l.section === 'main').map(l => l.name))], expectedNames);
    }
  }
  assert.equal(ids.size, 23);
});

test('ignored lines never activate calculators and incomplete catalogs report unknown cards', () => {
  const deck = { main: [{ name: 'Fairy Whispers', quantity: 0 }], material: [], sideboard: [line('Windmill Engineer')] };
  assert.deepEqual(calculatorRegistry(deck, catalog).calculators, []);
  const partial = calculatorRegistry({ ...deck, main: [line('Windmill Engineer'), line('unlisted')] }, catalog);
  assert.deepEqual(partial.missing, ['unlisted']);
  assert.ok(!partial.calculators.some(c => c.engine === 'keyword'));
});

test('subtype and resource pools preserve actual card dependencies', () => {
  const { calculators } = registry(['Cryogenic Ritual', 'Burst Asunder', 'Fractal of Rain', 'Fracturize']);
  const synergy = calculators.find(e => e.id === 'synergy/subtype:fractal');
  assert.ok(synergy?.cards.some(l => l.role === 'source' && l.name === 'Cryogenic Ritual'));
  assert.ok(synergy?.cards.some(l => l.role === 'consumer' && l.name === 'Burst Asunder'));
  assert.ok(calculators.some(e => e.id === 'resource/Reservable'));
  assert.ok(calculators.some(e => e.id === 'resource/Floating Memory'));
});
