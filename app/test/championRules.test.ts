import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Card } from '@gatcg/shared';
import { lineageFindings } from '../src/features/analytics/lineageFindings';
import { championNotifications } from '../src/features/analytics/championNotifications';

const cards = new Map<string, Card>(JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards.map((c: Card) => [c.name, c]));
const lines = (...names: string[]) => names.map(name => ({ name, quantity: 1 }));
const check = (champion: string, ...main: string[]) => lineageFindings({
  material: lines('Spirit of Fire', champion), main: lines(...main),
}, cards);

test('every non-Spirit champion card has a conditional check, even for short and alternate lines', () => {
  const names = new Set<string>();
  for (const card of cards.values()) {
    if (!card.types.includes('CHAMPION') || !card.level) continue;
    names.add(card.name.split(',')[0]);
    const rows = check(card.name, 'Fast Cure');
    assert.ok(rows.length, card.name);
    assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
    for (const row of rows) assert.doesNotMatch(row.metric, /NaN|Infinity/);
  }
  assert.ok(names.size >= 24);
  assert.deepEqual(check('Spirit of Water', 'Fast Cure'), []);
});

test('specific printed requirements count eligible cards and ignore similar cards', () => {
  const examples = [
    ['Alice, Golden Queen', 'command', "Bishop's Cross", 'Blazing Lunge'],
    ['Allen, Beast Beckoner', 'harmony', 'Volcanic Crescendo', 'Fast Cure'],
    ['Arisanna, Astral Zenith', 'starcalling', 'Cometfall', 'Astra Sight'],
    ['Beatrice, Program Architect', 'program', 'Protocol/AGGRESSION', 'Academy Attendant'],
    ['Casella, Volant Songstress', 'aria', 'Volcanic Crescendo', 'Fireball'],
    ['Ciel, Omenbringer', 'omens', 'Beguiling Coup', 'Aquifer Seneschal'],
    ['Dante, Aenean Initiate', 'aenean', 'Aenean Cryosalvo', 'Fireball'],
    ["Diana, Judgment's Arrow", 'aethercharge', 'Aetheric Calibration', 'Freezing Round'],
    ['Diao Chan, Enchantress', 'glimmer', 'Veiling Breeze', "Aetherwing's Ward"],
    ['Jin, Zealous Maverick', 'maverick', 'Blazing Lunge', 'Fast Cure'],
    ['Kongming, Fel Eidolon', 'eidolon', 'Fast Cure', 'Volcanic Crescendo'],
    ["Merlin, Amethyst's Glow", 'sheen', 'Coruscation', 'Fast Cure'],
    ['Mordred, Burnished Avenger', 'mordred', 'Blazing Lunge', 'Fireball'],
    ['Nico, Whiplash Allure', 'floating-', 'Ameliorating Mantra', 'Airship Cruiser'],
    ['Polkhawk, Bombastic Shot', 'ranger-reaction', "Aetherwing's Ward", 'Veiling Breeze'],
    ['Rai, Storm Seer', 'storm', 'Arcane Blast', 'Fireball'],
    ["Silvie, Earth's Tune", 'tera-ally', 'Slime King', 'Baby Blue Slime'],
    ['Tonoris, Genesis Aegis', 'obelisks', 'Bedlam Borough', 'Fast Cure'],
    ['Tristan, Hired Blade', 'preparation', 'Accepted Contract', 'Fast Cure'],
    ['Vanitas, Convergent Ruin', 'unarmed', 'Fireball', 'Volcanic Crescendo'],
    ['Zander, Deft Executor', 'executor', 'Veiling Breeze', 'Fireball'],
  ];
  for (const [name, id, hit, miss] of examples) {
    assert.ok(cards.has(hit) && cards.has(miss), name);
    const row = check(name, hit, miss).find(f => f.id.startsWith(id));
    assert.ok(row && row.evidence.kind === 'cards', name);
    assert.deepEqual(row.evidence.groups[0].lines, lines(hit), name);
  }
});

test('Material targets respect costs, sections and quantities and suggestions do not alter counts', () => {
  const deck = { main: lines('Beseeched Fatestone', 'Fast Cure'), material: lines('Spirit of Fire', 'Lorraine, Wandering Warrior', 'Guo Jia, Chosen Disciple') };
  const missing = lineageFindings(deck, cards);
  for (const row of missing) {
    assert.equal(row.priority, 'Attention');
    assert.ok(row.evidence.kind === 'cards' && row.evidence.suggestions?.length);
    assert.equal(row.evidence.groups[0].lines.length, 0);
    for (const name of row.evidence.suggestions) {
      const card = cards.get(name)!;
      assert.ok(card.types.includes('REGALIA'));
      if (row.id === 'starter-weapon') assert.equal(card.cost_memory, 0);
    }
  }
  deck.material.push(...lines('Fabled Ruby Fatestone', 'Fabled Emerald Fatestone', 'Biding Cinquedea'));
  const rows = lineageFindings(deck, cards);
  assert.equal(rows.find(r => r.id === 'starter-weapon')?.priority, 'Strength');
  assert.match(rows.find(r => r.id === 'fatestone')!.metric, /Lowest memory cost 7/);
  const diana = { main: lines('Freezing Round'), material: lines('Spirit of Water', 'Diana, Cursebreaker', 'Cascading Round') };
  assert.equal(lineageFindings(diana, cards)[0].priority, 'Attention');
  diana.material.push(...lines('Penetrator Round'));
  assert.equal(lineageFindings(diana, cards)[0].priority, 'Strength');
});

test('alternate branches, preparation timing and Spirit choices use the active cards', () => {
  assert.deepEqual(check('Rai, Storm Seer', 'Fireball').map(f => f.id), ['storm']);
  assert.match(check('Rai, Spellcrafter', 'Barrier Servant')[0].metric, /Main ×1/);
  assert.match(check('Arisanna, Lucent Arbiter', 'Fast Cure', 'Fireball', 'Fast Cure')[0].metric, /Cost 2 · 67%/);
  assert.equal(check("Nico, Rapture's Embrace", 'Fast Cure')[0].priority, 'Attention');
  assert.equal(check('Polkhawk, Boisterous Riot', 'Fast Cure').find(f => f.id === 'spirit-FIRE')?.priority, 'Strength');
  assert.match(check('Silvie, With the Pack', 'Academy Guide', 'Slime King')[0].context, /100% to see both/);
  assert.equal(check('Silvie, With the Pack', 'Academy Guide')[0].priority, 'Opportunity');
});

test('Casella uses the private Song section separately from Main', () => {
  const deck = { main: lines('Fast Cure'), material: lines('Spirit of Fire', 'Casella, Volant Songstress'), song: lines('Aiss Yustera', 'Chromatic') };
  const rows = championNotifications(deck, cards).findings;
  assert.match(rows.find(f => f.id === 'songs')!.metric, /2 distinct/);
  assert.match(rows.find(f => f.id === 'aria')!.metric, /None detected in Main/);
  deck.song.push(...lines('Chromatic'));
  assert.equal(championNotifications(deck, cards).findings.find(f => f.id === 'songs')?.priority, 'Attention');
});

test('Mordred checks the named Spirit and ignores same-element substitutes', () => {
  const deck = { main: lines('Blazing Lunge'), material: lines('Spirit of Water', 'Mordred, Burnished Avenger') };
  assert.ok(lineageFindings(deck, cards).some(f => f.id === 'flawless' && f.priority === 'Attention'));
  deck.material[0].name = 'Flawless Spirit of Mordred';
  assert.ok(!lineageFindings(deck, cards).some(f => f.id === 'flawless'));
});
