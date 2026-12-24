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

test('Dante counts Elysian cards separately from Aura and consumes the Test Subject once', () => {
  const material = ['Dante, Prodigal Swain', 'Dante, Aenean Initiate', 'Dante, Hemomancer', 'Dante, Hematic Overdrive'];
  const main = ['Aenean Ward', 'Bitter Union'];
  const r = scenario(material, main, { ends: 3, pages: 4, empower: 4 });
  assert.deepEqual([r.generated, r.spent, r.metrics['All upkeep paid chance']], [2, 2, 0]);
  assert.equal(r.metrics['Scavenge 10 hit chance'], 1);
  assert.equal(r.metrics['Divine Comedy reserve required'], 12);
  assert.equal(r.metrics['Self-damage after recovery'], 2);
  assert.equal(scenario(material, main, { subject: 0 }).metrics['Aura source available chance'], 0);
});

test('Allen checks three cards independently of board losses', () => {
  const main = ['Blissful Calling', 'Adorned Stag', 'Adorned Stag', 'Healing Aura'];
  const material = ['Allen, Beast Beckoner'];
  const r = scenario(material, main);
  assert.equal(r.metrics['Glimpse 3 match chance'], .75);
  assert.equal(r.metrics['Level 4 chance'], 1);
  assert.equal(scenario(material, main, { lost: 1 }).metrics['Level 4 chance'], 0);
});

test('Kongming direct flips and adjacent moves do not share draw triggers', () => {
  const material = ['Kongming, Wayward Maven', 'Kongming, Ascetic Vice', 'Kongming, Fel Eidolon'];
  const main = ['Solar Providence', 'Usurp the Winds'];
  const adjacent = scenario(material, main, { shifts: 0, ends: 0, adjacent: 2 });
  assert.equal(adjacent.remaining, 2);
  assert.equal(adjacent.metrics['Ascetic Vice draws'], 0);
  assert.equal(scenario(material, main).metrics['Ascetic Vice draws'], 2);
  const other = scenario([...material, 'Kongming, Erudite Strategist'], main, { strategist: 1, ends: 0 });
  assert.equal(other.remaining, 0);
  assert.equal(other.metrics['Strategist cards with matching direction'], 1);
  assert.equal(other.metrics['Ascetic Vice draws'], undefined);
});

test('Vanitas separates one seven-damage hit from total champion damage', () => {
  const material = ['Spirit of Wind', 'Vanitas, Obliviate Schemer', 'Vanitas, Convergent Ruin', 'Vanitas, Dominus Rex'];
  const r = scenario(material, ['Aenean Ward'], { base: 5, prior: 3 });
  assert.equal(r.metrics['Entry Glimpse depth'], 4);
  assert.equal(r.metrics['Seven-damage hit chance'], 0);
  assert.equal(r.metrics['Dominus Rex memory cost'], 0);
  assert.equal(scenario(material, ['Aenean Ward'], { base: 6 }).metrics['Seven-damage hit chance'], 1);
  assert.equal(scenario(material, ['Aenean Ward'], { hit: 0 }).metrics['Dominus Rex memory cost'], 3);
});

test('Mordred cannot replay an Attack taken on entry or spent as memory', () => {
  const material = ['Mordred, Burnished Avenger', 'Mordred, Flawless Blade', 'Mordred, Fated Luminary', 'Mordred, Aurelian Regent'];
  const main = ['Striking Tides'];
  assert.equal(scenario(material, main).generated, 0);
  const r = scenario(material, main, { entry: 0, memory: 1, replay: 1, same: 1 });
  assert.deepEqual([r.spent, r.metrics['Ephemerate chance'], r.metrics['Same-level draws']], [1, 0, 2]);
  assert.equal(scenario(material, main, { entry: 0, replay: 1, reserve: 2 }).spent, 0);
  assert.equal(scenario(material, main, { entry: 0, replay: 1, reserve: 3 }).spent, 1);
  assert.equal(scenario(material, ['Gleaming Cut'], { regent: 1 }).metrics['Luxem delevel exposure chance'], 1);
});

test('Polkhawk discounts Ranger Reactions down to zero, keeping ally distance separate', () => {
  const material = ['Polkhawk, Boisterous Riot', 'Polkhawk, Bombastic Shot'];
  const main = ['Dodge Roll', 'Bombastic Sprint', 'Blazing Bowman', 'Tinderflare Pivot'];
  const r = scenario(material, main, { reserve: 1 });
  assert.deepEqual([r.spent, r.metrics['Reactions paid'], r.metrics['Reserve saved']], [1, 2, 2]);
  assert.equal(r.metrics['Distant Ranger ally opportunity chance'], 0);
  const fire = scenario([...material, 'Spirit of Fire'], main, { pivot: 1 });
  assert.equal(fire.metrics['Distant Ranger ally opportunity chance'], 1);
  assert.equal(fire.metrics['Ranged power bonus'], 3);
});

test('Jin spends one durability only for attacks lacking a Polearm attack card', () => {
  const material = ['Jin, Fate Defiant', 'Jin, Zealous Maverick', 'Steel Halberd'];
  const r = scenario(material, ['Savage Swing', 'Blazing Bowman'], { attacks: 5 });
  assert.deepEqual([r.spent, r.metrics['Attacks supported'], r.metrics['Ally power added']], [2, 3, 3]);
  assert.equal(scenario(material, ['Savage Swing']).metrics['Ally power added'], 0);
});

test('Tonoris uses a shared Obelisk budget or transfers Greatsword power independently', () => {
  const material = ['Tonoris, Genesis Aegis', "Tonoris, Creation's Will"];
  const r = scenario(material, ['Automata Genesis'], { turns: 3, protection: 1, reserve: 3 });
  assert.equal(r.metrics['Damage prevention'], 2);
  assert.equal(r.metrics['Additional tokens summoned'], 1);
  assert.equal(r.remaining, 7);
  const swords = scenario(material, ['Automata Genesis'], { creation: 1, sacrifice: 2 });
  assert.deepEqual([swords.remaining, swords.metrics['Power transferred to another weapon']], [1, 6]);
  assert.equal(swords.metrics['Damage prevention'], undefined);
});

test('Striking Tides needs separate fuel and cannot spend the same card as Ephemerate', () => {
  const material = ['Mordred, Fated Luminary'];
  const main = ['Striking Tides', 'Savage Swing'];
  const r = scenario(material, main, { wake: 1, replay: 1 });
  assert.deepEqual([r.generated, r.spent, r.metrics['Striking Tides wake chance on hit']], [1, 1, 1]);
  assert.equal(r.metrics['Ephemerate chance'], 0);
  assert.equal(scenario(material, main, { wake: 1, memory: 1 }).metrics['Striking Tides wake chance on hit'], 0);
});
