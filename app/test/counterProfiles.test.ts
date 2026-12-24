import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { counterProfiles, profileForecast, type Card } from '@gatcg/shared';

const cards = JSON.parse(readFileSync(new URL('../../data/card-catalog.json', import.meta.url), 'utf8')).cards as Card[];
const catalog = new Map(cards.map(card => [card.name, card]));
const line = (name: string) => ({ name, quantity: 1 });
function run(material: string[], main: string[], settings: Record<string, number> = {}, song: string[] = []) {
  const deck = { main: main.map(line), material: material.map(line), song: song.map(line) };
  for (const name of [...material, ...main, ...song]) assert.ok(catalog.has(name), name);
  const profiles = counterProfiles(deck, catalog);
  assert.equal(profiles.length, 1);
  const result = profileForecast(profiles[0], deck, catalog, settings);
  assert.ok(result.forecast);
  const r = result.forecast;
  assert.equal(r.generated - r.spent, r.remaining);
  return r;
}

test('Casella checks five aria before paying one Song from the Song deck', () => {
  const r = run(['Casella, Volant Songstress', 'Casella, Wistful Refrain'], ['Surging Allegro'], { song: 1 }, ['Chromatic']);
  assert.deepEqual([r.generated, r.remaining, r.metrics['Wistful Refrain draw chance']], [7, 5, 1]);
});

test('Merlin separates opponent sheen from mastery and discounts only after transfer', () => {
  const material = ['Merlin, Memorite Vassal', "Merlin, Amethyst's Glow"];
  const main = ['Seep Into the Mind', 'Quiet Refraction'];
  assert.equal(run(material, main, { hit: 0 }).remaining, 2);
  const r = run(material, main);
  assert.deepEqual([r.remaining, r.metrics['Transfer damage'], r.metrics['Amethyst’s Glow activation cost']], [8, 3, 1]);
});

test('Guo Jia can choose alternative entry bonuses and cannot overspend quest', () => {
  const material = ['Guo Jia, Blessed Scion', "Guo Jia, Heaven's Favored"];
  assert.equal(run(material, ['Clash of Fates', 'Searing Truth'], { clash: 1 }).remaining, 5);
  assert.equal(run(material, ['Clash of Fates'], { clash: 1, scion: 0, favored: 0 }).spent, 0);
});

test('Rai cannot copy a spell with counters from its own resolution', () => {
  const material = ['Rai, Spellcrafter', 'Rai, Archmage', 'Rai, Mana Weaver'];
  const r = run(material, ['Empowering Enlightenment'], { copy: 1 });
  assert.deepEqual([r.remaining, r.spent], [4, 0]);
  assert.equal(run(material, ['Scorching Knowledge', 'Scorching Knowledge'], { copy: 1 }).spent, 4);
  assert.equal(run(material, ['Scorching Knowledge', 'Scorching Knowledge'], { turns: 1, draw: 1 }).remaining, 0);
});

test('Tristan checks Hired Blade before Shadowdancer, and Grim Stalker can spend three', () => {
  const r = run(['Tristan, Underhanded', 'Tristan, Hired Blade', 'Tristan, Shadowdancer'], ['Elucidate Plans']);
  assert.deepEqual([r.metrics['Hired Blade cards drawn'], r.remaining], [1, 4]);
  assert.equal(run(['Tristan, Grim Stalker'], ['Elucidate Plans'], { kill: 1 }).remaining, 0);
});

test('Zander can return a resolved action but cannot return an ally', () => {
  const material = ['Zander, Prepared Scout', 'Zander, Deft Executor', "Zander, Corhazi's Chosen"];
  assert.equal(run(material, ['Strategic Planning'], { return: 1 }).spent, 1);
  assert.equal(run(material, ['Blackmarket Broker'], { return: 1 }).spent, 0);
});

test('Lorraine reserves Charge Static for casting or banishment, never both', () => {
  const material = ['Lorraine, Arclight Saber'];
  assert.equal(run(material, ['Charge Static', 'Arcane Blast']).remaining, 7);
  assert.equal(run(material, ['Charge Static'], { charges: 0 }).remaining, 4);
  assert.equal(run(material, Array(9).fill('Arcane Blast'), { banished: 9 }).remaining, 10);
});

test('Ciel uses each available card once and checks the five omen threshold', () => {
  const r = run(['Ciel, Loyal Valet', "Ciel, Mirage's Grave"], ['Unforgotten Will', ...Array(4).fill('Healing Aura')], { end: 6, mirage: 1 });
  assert.deepEqual([r.remaining, r.metrics['Attack power bonus'], r.metrics['Potential trigger damage']], [5, 3, 10]);
});

test('Nico filters class-locked floating memory and adds Magebane Lash once', () => {
  const r = run(['Nico, Whiplash Allure', 'Magebane Lash'], ['Crystal Accretion', 'Heighten Spellcraft'], { weapon: 1, hits: 2 });
  assert.equal(r.metrics['Potential cards milled'], 4);
});

test('Kingslayer counts new even crossings and uses final parity for the bonus', () => {
  const r = run(['Merlin, Kingslayer'], ['Healing Aura'], { starting: 1, phases: 4 });
  assert.deepEqual([r.remaining, r.metrics['Cards drawn'], r.metrics['Latest attack power bonus']], [5, 2, 0]);
});

test('Silvie grants one entry bonus per eligible window', () => {
  const r = run(['Silvie, Wilds Whisperer', 'Silvie, Slime Sovereign'], ['Baby Blue Slime', 'Baby Blue Slime', 'Adorned Stag']);
  assert.deepEqual([r.remaining, r.metrics['Allies buffed']], [3, 2]);
});

test('Beatrice tests seven Automatons after summoning Servitors', () => {
  const material = ['Beatrice, Master Directive'];
  const main = Array(5).fill('Academy Attendant');
  assert.equal(run(material, main, { board: 4, prior: 1 }).remaining, 0);
  assert.equal(run(material, main, { prior: 1 }).remaining, 7);
  assert.equal(run(material, main, { activate: 0, tokens: 4, prior: 1 }).remaining, 0);
});

test('Casella blocks partial Song data and missing entries never enable other profiles', () => {
  const deck = { main: [line('Healing Aura')], material: [line('Casella, Volant Songstress')], song: [line('Unknown Song')] };
  const [profile] = counterProfiles(deck, catalog);
  assert.match(profileForecast(profile, deck, catalog).error ?? '', /Unknown Song/);
  assert.deepEqual(counterProfiles({ ...deck, material: [] }, catalog), []);
});

test('one Automaton in two cards gives a half chance to reach the buff threshold', () => {
  const result = run(['Beatrice, Master Directive'], ['Academy Attendant', 'Healing Aura'], { seen: 1, tokens: 4, prior: 1 });
  assert.ok(Math.abs(result.thresholds[0].chance - 0.5) < 0.025);
});

test('choosing a Tristan branch excludes the other level two effect', () => {
  const material = ['Tristan, Underhanded', 'Tristan, Hired Blade', 'Tristan, Grim Stalker'];
  const hired = run(material, ['Strategic Planning'], { grim: 0, awake: 5 });
  const grim = run(material, ['Strategic Planning'], { grim: 1, awake: 5 });
  assert.equal(hired.remaining, 2);
  assert.equal(grim.remaining, 7);
  assert.equal(grim.metrics['Hired Blade cards drawn'], undefined);
});

const architect = 'Beatrice, Program Architect';
const directive = 'Beatrice, Master Directive';
const program = 'Protocol/BLITZ';
const bot = 'Academy Attendant';

test('compile access counts copies by subtype and excludes Material and Song', () => {
  const deck = { main: [line(program), line('Kizuna AI, Virtual Artist'), { name: bot, quantity: 2 }],
    material: [line(architect), line('Programmatica Prime')], song: [line('Chromatic')] };
  const [profile] = counterProfiles(deck, catalog);
  const result = profileForecast(profile, deck, catalog, { seen: 2 });
  const odds = result.programs!;
  assert.deepEqual([odds.copies, odds.size], [2, 4]);
  assert.ok(Math.abs(odds.none - 1/6) < 1e-12);
  assert.ok(Math.abs(odds.one - 4/6) < 1e-12);
  assert.ok(Math.abs(odds.twoPlus - 1/6) < 1e-12);
  assert.equal(profileForecast(profile, deck, catalog, { seen: 0 }).programs?.none, 1);
  assert.equal(profileForecast(profile, deck, catalog, { seen: 4 }).programs?.twoPlus, 1);
});

test('one entry caps compilation at two and replenishes memory once per Program', () => {
  const r = run([architect], [program, program, program]);
  assert.equal(r.remaining, 2);
  assert.equal(r.metrics['Memory draws on entry'], 2);
  assert.equal(run([architect], [program, program], { compile: 1 }).remaining, 1);
});

test('Master Directive needs unspent compiled fuel and a qualifying board in the same sample', () => {
  const material = [architect, directive];
  const main = [...Array(5).fill(bot), program];
  assert.equal(run(material, main).remaining, 7);
  assert.equal(run(material, main, { seen: 5 }).remaining, 0);
  assert.equal(run(material, main, { used: 1 }).remaining, 0);
  assert.equal(run(material, main, { compile: 0 }).remaining, 0);
  assert.equal(run([directive], main).remaining, 0);
  assert.equal(run(material, Array(7).fill(bot)).remaining, 0);
  assert.equal(run(material, [...main, program]).metrics['Compiled cards left'], 1);
});

test('Mana Weaver spends before resolving both copies and competes with early draws', () => {
  const material = ['Rai, Spellcrafter', 'Rai, Archmage', 'Rai, Mana Weaver', 'Jewel of Enlightenment'];
  const main = ['Empowering Enlightenment'];
  const r = run(material, main, { jewel: 1, copy: 1 });
  assert.deepEqual([r.generated, r.spent, r.remaining], [6, 4, 2]);
  const early = run(material, main, { jewel: 1, early: 1, copy: 1 });
  assert.deepEqual([early.spent, early.metrics['Spells copied']], [3, 0]);
});

test('Storm Seer reserves Arcane Mage Spells before activating Peer into Mana', () => {
  const material = ['Rai, Spellcrafter', 'Rai, Archmage', 'Rai, Storm Seer'];
  const r = run(material, ['Peer into Mana', 'Arcane Blast'], { banish: 1 });
  assert.deepEqual([r.generated, r.metrics['Storm Seer level'], r.metrics['Archmage triggers']], [9, 4, 1]);
  assert.equal(run(material, ['Careful Study']).generated, 8);
});

test('Casella pays in sequence and only converts Skyward Requiem once', () => {
  const material = ['Casella, Volant Songstress'];
  const main = ['Opening Refrain', 'Opening Refrain'];
  const songs = ['Skyward Requiem', 'Chromatic'];
  const r = run(material, main, { sings: 2 }, songs);
  assert.deepEqual([r.generated, r.spent, r.metrics['Distinct Premieres']], [4, 3, 2]);
  const repeat = run(material, main, { sings: 2, repeat: 1 }, songs);
  assert.deepEqual([repeat.generated, repeat.spent, repeat.metrics['Distinct Premieres']], [4, 2, 1]);
  assert.equal(run(material, ['Healing Aura'], { sings: 2 }, songs).spent, 0);
});

test('Cantatrice cannot convert a Premiere after banishing Volant', () => {
  const material = ['Casella, Volant Songstress', "Casella, Sky's Cantatrice"];
  const r = run(material, ['Healing Aura'], { lineage: 1 }, ['Skyward Requiem']);
  assert.equal(r.remaining, 1);
});

test('CPU Bot needs empty stock and Instantiation needs a separate remaining Program', () => {
  const main = ['CPU Bot', 'Instantiation', program, program, program];
  assert.equal(run([architect], main, { extra: 1, compile: 0 }).remaining, 2);
  assert.equal(run([architect], main, { extra: 1, compile: 1 }).remaining, 2);
  assert.equal(run([architect], ['Instantiation', program], { extra: 1 }).remaining, 1);
  assert.equal(run([directive], main, { extra: 1, board: 0, activate: 0 }).metrics['Compiled cards left'], 1);
});

test('Hiemal Droid recovers a spent Program before Directive while counting once on board', () => {
  const main = [program, 'Hiemal Droid'];
  const options = { tokens: 4, used: 1, recycle: 1 };
  assert.equal(run([architect, directive], main, options).remaining, 7);
  assert.equal(run([architect, directive], main, { ...options, board: 0 }).metrics['Programs recovered'], 0);
  assert.equal(run([architect, directive], main, { ...options, used: 0 }).metrics['Programs recovered'], 0);
});

test('Water entry selects one Floating Memory and bottoms the other before Lash', () => {
  const material = ["Nico, Rapture's Embrace", 'Nico, Whiplash Allure'];
  const main = ['Crystal Accretion', 'Crystal Accretion'];
  assert.equal(run([...material, 'Spirit of Water'], main).remaining, 1);
  assert.equal(run([...material, 'Spirit of Water'], main, { water: 0 }).remaining, 2);
  assert.equal(run([...material, 'Flawless Spirit of Mordred'], main).remaining, 2);
  assert.equal(run([material[0], 'Spirit of Water'], main).remaining, 1);
});

test('Omenbringer caps discards and keeps earlier omens out of Mirage damage', () => {
  const material = ['Ciel, Loyal Valet', 'Ciel, Omenbringer', "Ciel, Mirage's Grave"];
  const r = run(material, Array(6).fill('Healing Aura'), { end: 6, before: 3, discard: 2, mirage: 1 });
  assert.equal(r.metrics['Omenbringer memory draws'], 2);
  assert.equal(r.metrics['Potential trigger damage'], 6);
  assert.equal(r.metrics['Lineage Release threshold chance'], 1);
});

test('Shadowreaver grants two draws only on the same-level follow-up', () => {
  const material = ['Tristan, Shadowreaver', 'Tristan, Shadowdancer'];
  const main = ['Healing Aura'];
  assert.equal(run(material, main).metrics['Same-level cards drawn'], 0);
  assert.equal(run(material, main, { reaver: 1, sameLevel: 0 }).remaining, 0);
  const r = run(material, main, { reaver: 1 });
  assert.equal(r.metrics['Same-level cards drawn'], 2);
  assert.equal(r.remaining, 1);
});
