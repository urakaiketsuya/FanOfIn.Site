import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { counterProfiles, profileForecast, type Card } from '@gatcg/shared';

const cards = JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards as Card[];
const catalog = new Map(cards.map(c => [c.name, c]));
const line = (name: string) => ({ name, quantity: 1 });
function scenario(material: string[], main: string[], options: Record<string, number> = {}) {
  for (const name of [...material, ...main]) assert.ok(catalog.has(name), name);
  const deck = { main: main.map(line), material: material.map(line) };
  const profiles = counterProfiles(deck, catalog);
  assert.equal(profiles.length, 1);
  const result = profileForecast(profiles[0], deck, catalog, options);
  assert.ok(result.forecast);
  return { ...result.forecast, access: result.access, stone: profiles[0].materialSource };
}

const guo = 'Guo Jia, Chosen Disciple';
const ruby = 'Fabled Ruby Fatestone';
test('Chosen Disciple selects the cheapest available stone and Ruby triggers alongside the printed quest', () => {
  const material = [guo, 'Fabled Sapphire Fatestone', ruby];
  const main = ['Searing Truth'];
  const r = scenario(material, main, { plays: 1 });
  assert.equal(r.stone, ruby);
  assert.equal(r.remaining, 2);
  assert.equal(r.metrics['Quest from Fatestone'], 1);
  assert.equal(scenario(material, main, { active: 0 }).remaining, 1);
  assert.equal(scenario(material, main, { plays: 0 }).remaining, 0);
});

test('each stone counts its event and spends exactly its own transformation threshold', () => {
  for (const [name, card, gain] of [
    ['Ruby', 'Vermilion Decree', 1], ['Emerald', 'Zephyr', 1],
    ['Sapphire', 'Tidestone Bovine', 1], ['Azurite', 'Dungeon Guide', 2],
  ] as const) {
    const stone = 'Fabled ' + name + ' Fatestone';
    const cost = catalog.get(stone)!.cost_memory!;
    const r = scenario([guo, stone], [card], { events: cost - gain, transform: 1 });
    assert.deepEqual([r.generated, r.spent, r.remaining], [cost, cost, 0]);
    assert.equal(r.metrics['Transform chance at ' + cost], 1);
    assert.equal(scenario([guo, stone], [card], { events: cost - gain - 1, transform: 1 }).spent, 0);
  }
});

test('Clash spending can delay transformation', () => {
  const r = scenario([guo, ruby], ['Searing Truth', 'Clash of Fates'], { events: 5, clash: 1, transform: 1 });
  assert.equal(r.remaining, 6);
  assert.equal(r.metrics['Quest still needed'], 1);
});

const zander = ['Zander, Prepared Scout', 'Zander, Deft Executor'];
test('non-generator Assassin actions and attacks qualify only when available in graveyard', () => {
  for (const name of ["Lightweaver's Assault", 'Gleaming Cut']) {
    const r = scenario(zander, [name], { return: 1 });
    assert.deepEqual([r.generated, r.spent, r.remaining], [3, 1, 2]);
    assert.equal(scenario(zander, [name], { grave: 0, return: 1 }).spent, 0);
  }
  assert.equal(scenario(zander, ['Searing Truth', 'Blackmarket Broker'], { return: 1 }).spent, 0);
});

test('a preparation action is one return target, never two', () => {
  const r = scenario(zander, ['Uncover the Plot'], { return: 1 });
  assert.equal(r.metrics['Eligible graveyard targets'], 1);
  assert.equal(r.remaining, 4);
  assert.equal(scenario(zander, ['Uncover the Plot', 'Healing Aura'], { seen: 1 }).access?.[0].chance, .5);
});

const thief = 'Merlin, Memory Thief', king = 'Merlin, Kingslayer';
test('Memory Thief uses Mage Floating Memory and consumes distinct targets within the activation limit', () => {
  const main = ['Heighten Spellcraft', 'Crystal Accretion'];
  const r = scenario([thief], main, { grave: 2, external: 1, rests: 2 });
  assert.equal(r.remaining, 2);
  assert.equal(scenario([thief], main, { grave: 2, rests: 5 }).remaining, 2);
  assert.equal(scenario([thief], main, { grave: 0, external: 1 }).remaining, 1);
  assert.equal(scenario([thief], main, { rests: 0 }).remaining, 0);
});

test('Memory Thief sets parity before Kingslayer recollection and checks attack access', () => {
  const r = scenario([thief, king], ['Crystal Accretion', 'Gleaming Cut'], { phases: 1 });
  assert.equal(r.metrics['Cards drawn'], 1);
  assert.equal(r.metrics['Bonus with attack card chance'], 1);
  assert.equal(scenario([thief, king], ['Crystal Accretion'], { phases: 1 }).metrics['Bonus with attack card chance'], 0);
  assert.equal(scenario([king], ['Crystal Accretion'], { phases: 1 }).metrics['Cards drawn'], 0);
});

const silvie = ['Silvie, Wilds Whisperer', 'Silvie, With the Pack'];
test('With the Pack draws by subtype presence, subject to board capacity', () => {
  const main = ['Adorned Stag', 'Blue Slime'];
  for (const board of [0, 1, 2]) {
    const r = scenario(silvie, main, { board });
    assert.equal(r.metrics['With the Pack draws'], board);
    assert.equal(r.metrics[board + '-card draw chance'], 1);
  }
  assert.equal(scenario(silvie, ['Adorned Stag', 'Adorned Stag']).metrics['With the Pack draws'], 1);
});

test('joint subtype access samples without replacement and conserves Slime copies', () => {
  const r = scenario(silvie, ['Adorned Stag', 'Blue Slime', 'Healing Aura', 'Healing Aura'], { seen: 2 });
  assert.ok(Math.abs(r.metrics['2-card draw chance'] - 1 / 6) < .025);
  assert.ok(Math.abs(r.metrics['0-card draw chance'] - 1 / 6) < .025);
  assert.equal(r.access?.[0].chance, .5);
  const all = [...silvie, 'Silvie, Slime Sovereign'];
  assert.equal(scenario(all, ['Blue Slime']).remaining, 1);
  assert.equal(scenario(all, ['Blue Slime', 'Blue Slime']).remaining, 3);
});

test('innate Fatestone events are explicit and inactive stones cannot contribute', () => {
  const material = [guo, 'Fabled Emerald Fatestone'];
  const main = ['Zephyr'];
  assert.equal(scenario(material, main, { innate: 4 }).remaining, 2);
  assert.equal(scenario(material, main, { active: 0, innate: 1, events: 5 }).remaining, 0);
  assert.equal(scenario([guo, ruby], ['Searing Truth', 'Clash of Fates'],
    { innate: 5, clash: 1 }).metrics['Transformation delayed by Clash chance'], 1);
});

test('Lorraine counts printed Sword durability once and removes the returned Sword from Crux power', () => {
  const material = ['Lorraine, Wandering Warrior', 'Lorraine, Crux Knight', 'Lorraine, Spirit Ruler', 'Sword of Seeking'];
  const r = scenario(material, ['Clean Cut', 'Gleaming Cut'], { used: 1 });
  assert.deepEqual([r.generated, r.spent, r.remaining], [5, 1, 4]);
  assert.equal(r.metrics['Zero-memory weapon targets'], 1);
  assert.equal(r.metrics['Main attacks per Material weapon'], 2);
  assert.equal(r.metrics['Crux Knight power bonus'], 0);
  assert.equal(r.access?.[1].copies, 1);
  assert.equal(scenario(material, ['Clean Cut'], { returnSword: 0 }).metrics['Crux Knight power bonus'], 1);
  assert.equal(scenario(material, ['Clean Cut'], { banished: 0 }).generated, 2);
});

test('Honed replacement draws include misses, cap at three and need a Sword', () => {
  const honed = ['Lorraine, Honed Operative', 'Lorraine, Blademaster'];
  const main = Array(4).fill('Gleaming Cut');
  assert.equal(scenario(honed, main).generated, 0);
  const material = [...honed, 'Sword of Seeking'];
  assert.equal(scenario(material, main, { redraw: 5, kills: 1 }).generated, 5);
  const r = scenario(material, ['Gleaming Cut', 'Harvest Herbs'], { redraw: 1, kills: 2 });
  assert.ok(Math.abs(r.generated - 2.5) < .04);
  assert.equal(r.metrics['On Kill draws'], 2);
});

test('Arrow needs an equipped Aetherwing and consumes all charges on one attack', () => {
  const material = ['Diana, Aether Dilettante', "Diana, Judgment's Arrow", 'Aquamirage Whisper'];
  const main = Array(3).fill('Burning Aethercharge');
  assert.equal(scenario(material, main).generated, 0);
  const r = scenario(material, main, { distant: 1, fire: 1 });
  assert.deepEqual([r.generated, r.spent, r.metrics['Arrow memory draws']], [2, 2, 2]);
  assert.equal(scenario(material, main, { wing: 1, seen: 1 }).remaining, 1);
});

test('Duelist and Cursebreaker share Material Bullets and Gun loads require a weapon', () => {
  const material = ['Diana, Cursebreaker', 'Diana, Deadly Duelist', 'Plated Bullet', 'Cascading Round'];
  const main = ['Focusing Round'];
  assert.equal(scenario(material, main, { curses: 4 }).generated, 0);
  material.push('Prototype Pistol');
  assert.equal(scenario(material, main, { curses: 3 }).generated, 2);
  const r = scenario(material, main, { curses: 5, shots: 4 });
  assert.equal(r.metrics['Curses banished'], 5);
  assert.equal(r.metrics['Cursebreaker Bullets taken'], 1);
  assert.equal(r.spent, 3);
  assert.equal(scenario(material, main, { curses: 4, duelist: 0 }).metrics['Cursebreaker Bullets taken'], 2);
});

test('Gather matches the six equally likely Herbs and spends at most one pair', () => {
  const material = ['Arisanna, Master Alchemist'];
  for (const [other, chance] of [1/6, 4/9, 13/18, 49/54, 319/324, 1].entries()) {
    const r = scenario(material, ['Harvest Herbs'], { other });
    assert.ok(Math.abs(r.metrics['Same-name pair chance'] - chance) < 1e-10);
    assert.ok(Math.abs(r.spent - 2 * chance) < .001);
  }
  const r = scenario([...material, 'Arisanna, Herbalist Prodigy'], ['Harvest Herbs'], { plays: 1, draw: 0 });
  assert.equal(r.remaining, 5);
});

test('Starcalling saves one best cost and Arbiter checks one random top card by quantity', () => {
  const material = ['Arisanna, Astral Zenith', 'Arisanna, Lucent Arbiter'];
  const main = ['Cometfall', 'Cometfall', 'Harvest Herbs'];
  const r = scenario(material, main, { target: 5 });
  assert.equal(r.metrics['Zenith reserve saved this turn'], 2);
  assert.ok(Math.abs(r.metrics['Lucent Arbiter match chance'] - 2/3) < 1e-10);
  const one = scenario(material, main, { glimpse: 1 });
  assert.ok(Math.abs(one.metrics['Starcalling option chance'] - 2/3) < .04);
});

test('optional load effects only use charges left after Arrow', () => {
  const material = ["Diana, Judgment's Arrow", 'Aquamirage Whisper'];
  const r = scenario(material, Array(3).fill('Burning Aethercharge'), { wing: 1, loads: 3 });
  assert.equal(r.access?.[2].copies, 3);
  assert.equal(r.generated, 3);
  assert.equal(r.metrics['Arrow memory draws'], 2);
});

test('Gather includes mid-sentence effects and leaves variable counts to the scenario', () => {
  const r = scenario(['Arisanna, Herbalist Prodigy'], ['Nurture Crops', 'Cultivate', 'Waterveil Apostle'], { plays: 3 });
  assert.equal(r.generated, 5);
  assert.equal(r.access?.[0].copies, 2);
});
