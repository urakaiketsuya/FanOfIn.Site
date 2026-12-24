import type { Card } from '@gatcg/shared';
import { extractProducedTokens, extractsEmpowerGrant } from '../../lib/cardIntent';
import { computeFloatingMemory } from '../../lib/deckIdentity';

export type Match = (card: Card) => boolean;
export type Rule = {
  id: string;
  label: string;
  match: Match;
  advice: string;
  section?: 'material';
  minimum?: number;
  optional?: boolean;
  seen?: number;
};

const type = (name: string): Match => c => c.types.includes(name);
const sub = (...names: string[]): Match => c => names.some(n => c.subtypes.includes(n));
const ally = (...names: string[]): Match => c => c.types.includes('ALLY') && names.some(n => c.subtypes.includes(n));
const text = (pattern: RegExp): Match => c => pattern.test((c.effect ?? '').replace(/\*\([^)]*\)\*/g, '').replaceAll('*', ''));
const attack = type('ATTACK');
const mageSpell: Match = c => c.subtypes.includes('MAGE') && c.subtypes.includes('SPELL');
const preparation = text(/put (?:a|one|two|three|four|X) preparation counters? on your champion/i);
const floating = (champion: Card): Match => c => {
  const result = computeFloatingMemory([{ name: c.name, quantity: 1 }], new Map([[c.name, c]]), champion.name.split(',')[0], champion.classes);
  return result.base + result.classBonus > 0;
};

/** Each check is conditional on a specific printed card in Material. Branches can
 * coexist, so shared checks have stable IDs and are added only once. */
export function championRules(champions: Card[]): Rule[] {
  const present = new Map(champions.map(c => [c.name, c]));
  const has = (...names: string[]) => names.some(name => present.has(name));
  const rules: Rule[] = [];
  const main = (id: string, label: string, match: Match, advice: string, options: Partial<Pick<Rule, 'optional' | 'seen'>> = {}) =>
    rules.push({ id, label, match, advice, ...options });
  const material = (id: string, label: string, match: Match, advice: string, minimum = 1, optional = false) =>
    rules.push({ id, label, match, advice, section: 'material', minimum, optional });
  const optional = { optional: true };

  if (has('Alice, Distorted Queen'))
    main('specters', 'Alice · Specter allies', ally('SPECTER'), 'Use Specter deaths to build haunt counters on Phantasmagoria.', optional);
  if (has('Alice, Golden Queen'))
    main('command', 'Alice · Chessman Command attacks', c => attack(c) && sub('CHESSMAN')(c) && sub('COMMAND')(c), 'Choose Chessman Commands for Golden Queen’s +1 power.', optional);
  if (has('Alice, Phantom Monarch'))
    main('curse', 'Alice · Curse cards', sub('CURSE'), 'Check for a Curse in Alice’s lineage before playing an advanced card to avoid 7 damage. Main copies alone do not protect her.', optional);
  if (has("Alice, Whim's Monarch"))
    main('chessman', 'Alice · Chessman cards', sub('CHESSMAN'), 'Use Glimpse 3 to leave a Chessman on top for the reveal.', { seen: 3 });
  if (has("Alice, Trifle's Royalty", 'Alice, Golden Queen'))
    main('chess-allies', 'Alice · Chessman allies', ally('CHESSMAN'), has("Alice, Trifle's Royalty") ? 'Count Pawns on the field toward the three allies needed to draw into memory.' : 'Keep Chessman allies awake for Golden Queen’s prevention.', optional);

  if (has('Allen, Beast Beckoner')) {
    main('harmony', 'Allen · Harmony or Melody', sub('HARMONY', 'MELODY'), 'Leave a Harmony or Melody on top after Glimpse 3.', { seen: 3 });
    main('beckon', 'Allen · Animals and Beasts', ally('ANIMAL', 'BEAST'), 'Keep two Animal or Beast allies in play for +2 level.');
  }
  if (has('Arisanna, Herbalist Prodigy', 'Arisanna, Master Alchemist'))
    main('herbs', 'Arisanna · Herb and Gather effects', text(/\b(?:gather|herbs?)\b/i), has('Arisanna, Master Alchemist') ? 'Save two Herbs with the same name for the end-phase draw.' : 'Pair the two opening gathers with cards that use Herbs.', optional);
  if (has('Arisanna, Astral Zenith'))
    main('starcalling', 'Arisanna · Paid Starcalling', text(/starcalling\s*[—–-]\s*\([1-9X]/i), 'Use the once-per-turn waiver on a nonzero Starcalling cost.');
  if (has('Beatrice, Program Architect'))
    main('program', 'Beatrice · Programs', sub('PROGRAM'), 'Hold up to two Programs in hand or memory for Program Architect to compile.', { seen: 7 });
  if (has('Beatrice, Cybernetic Catalyst', 'Beatrice, Master Directive'))
    main('automata', 'Beatrice · Automaton allies', ally('AUTOMATON'), has('Beatrice, Master Directive') ? 'Include summoned Servitors when counting to seven Automaton allies.' : 'Use a Powercell instead if you want to keep an Automaton on the field.', optional);

  if (has('Casella, Volant Songstress', 'Casella, Wistful Refrain'))
    main('aria', 'Casella · Extra Empower sources', extractsEmpowerGrant, has('Casella, Wistful Refrain') ? 'Add at least one extra aria before Refrain if converting both Empower 2 effects for the draw.' : 'Convert Empower into aria before leveling Casella.', optional);
  if (has("Casella, Sky's Cantatrice"))
    main('cantatrice', 'Casella · Arcane cards', c => c.element === 'ARCANE', 'Count only banished Arcane cards for recovery. Preserve a non-Spirit inner champion to sing.', optional);
  if (has('Ciel, Loyal Valet'))
    main('servile', 'Ciel · Attack cards', attack, 'Use a champion attack with five omens to draw into memory. Weapons can also enable attacks.', optional);
  if (has('Ciel, Loyal Valet', 'Ciel, Omenbringer', "Ciel, Mirage's Grave"))
    main('omens', 'Ciel · Omen counter effects', text(/\bput\b[^.]*\bomen counters?\b/i), has("Ciel, Mirage's Grave") ? 'Place an omen counter on a banished card to trigger 2 damage.' : has('Ciel, Omenbringer') ? 'Build extra omens before Omenbringer. Lineage Release requires six.' : 'Use the end-phase ability to turn a spent card into an omen.', optional);

  if (has('Dante, Aenean Initiate'))
    main('aenean', 'Dante · Aenean Spells', c => sub('AENEAN')(c) && sub('SPELL')(c), 'Keep Aenean Spells in Main for Scavenge 10.');
  if (has('Dante, Hemomancer'))
    main('hemomancer', 'Dante · Spell actions with damage text', c => type('ACTION')(c) && sub('SPELL')(c) && text(/\bdeals?\b[^.]*\bdamage\b/i)(c), 'Empower a damaging Spell action before its first damage to recover 2.');
  if (has('Dante, Hematic Overdrive', 'Dante, Prodigal Swain'))
    main('elysian', 'Dante · Elysian cards', sub('ELYSIAN'), has('Dante, Hematic Overdrive') ? 'Reserve an Elysian object or card each end phase to keep Dante alive. A Test Subject token covers one sacrifice.' : 'Use the starting Test Subject as an Elysian sacrifice before spending a card from hand.', optional);

  if (has('Diana, Keen Huntress'))
    material('gun', 'Diana · Guns', sub('GUN'), 'Keep a Gun in Material for Keen Huntress’s Lineage Release.');
  if (has('Diana, Deadly Duelist', 'Diana, Cursebreaker')) {
    const double = has('Diana, Cursebreaker');
    material('bullets', 'Diana · Bullets', sub('BULLET'), double ? 'Reserve two Bullets for Cursebreaker once four Curses are in her lineage.' : 'Include a Material Bullet for Deadly Duelist to fetch.', double ? 2 : 1);
  }
  if (has('Diana, Aether Dilettante', "Diana, Judgment's Arrow"))
    material('aetherwing', 'Diana · Aetherwing weapons', c => type('WEAPON')(c) && sub('AETHERWING')(c), has('Diana, Aether Dilettante') ? 'Become distant before Aether Dilettante enters to fetch an Aetherwing.' : 'Have an Aetherwing weapon in play before Judgment’s Arrow enters.');
  if (has("Diana, Judgment's Arrow"))
    main('aethercharge', 'Diana · Aethercharges', sub('AETHERCHARGE'), 'Hold up to two charges in hand or memory to load and replace them.');
  if (has('Diana, Moonpiercer', 'Diana, Duskstalker', 'Diana, Aether Dilettante'))
    main('distance', 'Diana · Distance effects', text(/(?:your champion|target unit) becomes? distant/i), 'Use a distance effect on Diana when she is no longer distant.', optional);

  if (has('Diao Chan, Enchantress'))
    main('glimmer', 'Diao Chan · Reaction Spells', c => sub('REACTION')(c) && sub('SPELL')(c), 'Reserve a Reaction Spell in memory. Two starting glimmer counters cover a cost up to 2.');
  if (has('Diao Chan, Dreaming Wish'))
    main('phantasia', 'Diao Chan · Phantasias', type('PHANTASIA'), 'Keep Phantasias in play to replenish glimmer at end phase.', optional);

  if (has('Diao Chan, Idyll Corsage'))
    main('wither', 'Diao Chan · Wither effects', text(/wither counters?/i), 'Place wither counters on entry where your other effects can use them.', optional);

  if (has('Guo Jia, Chosen Disciple'))
    material('fatestone', 'Guo Jia · Fatestone regalia', c => type('REGALIA')(c) && sub('FATESTONE')(c), 'Check the lowest memory cost first. Chosen Disciple must take a cheapest Fatestone.');
  if (has('Guo Jia, Blessed Scion', "Guo Jia, Heaven's Favored"))
    main('quest', 'Guo Jia · Quest counter effects', text(/\bquest counters?\b/i), 'Weigh spending quest counters against transforming your Fatestone for the Shenju discount.', optional);

  if (has('Jin, Zealous Maverick'))
    main('maverick', 'Jin · Attack cards', attack, 'Attack on the entry turn for +1 power and a wake. Keep a second attack or weapon ready.', optional);
  if (has('Jin, Undying Resolve'))
    main('immortality', 'Jin · Recovery effects', text(/\brecover (?:[0-9]+|X)\b/i), 'Recover before the end phase if Jin is relying on immortality to survive.', optional);

  if (has('Kongming, Wayward Maven', 'Kongming, Ascetic Vice', 'Kongming, Erudite Strategist'))
    main('currents', 'Kongming · Shifting Currents effects', text(/shifting currents/i), has('Kongming, Ascetic Vice') ? 'Plan a North to South change to draw with Ascetic Vice.' : 'Set the direction at end phase for your next directional effect.', optional);
  if (has('Kongming, Fel Eidolon'))
    main('eidolon', 'Kongming · Spells', sub('SPELL'), 'Chain Spell activations to rotate the Currents one adjacent step at a time.');

  if (has('Lorraine, Wandering Warrior'))
    material('starter-weapon', 'Lorraine · Zero-memory weapons', c => type('WEAPON')(c) && c.cost_memory === 0, 'Include a zero-memory weapon for Wandering Warrior to materialize.');
  if (has('Lorraine, Blademaster'))
    main('blademaster', 'Lorraine · Attack cards', attack, 'Time attacks for Blademaster’s entry turn to get +2 power and draw on kill.', optional);
  if (has('Lorraine, Honed Operative', 'Lorraine, Spirit Ruler', 'Lorraine, Ascendant Wings')) {
    const cheap = has('Lorraine, Spirit Ruler');
    material('swords', cheap ? 'Lorraine · Swords costing 0 or 1' : 'Lorraine · Swords',
      c => type('REGALIA')(c) && sub('SWORD')(c) && (!cheap || (c.cost_memory != null && c.cost_memory <= 1)),
      cheap ? 'Banish a qualifying Sword before Spirit Ruler enters to bring it back with extra durability.' : 'Plan which Sword to have on the field before using the bonus.');
  }
  if (has('Lorraine, Arclight Saber'))
    main('static', 'Lorraine · Arcane cards', c => c.element === 'ARCANE', 'Count up to seven banished Arcane cards toward extra static counters.', optional);
  if (has('Lorraine, Crux Knight'))
    material('crux', 'Lorraine · Regalia weapons', c => type('REGALIA')(c) && type('WEAPON')(c), 'Banish spent regalia weapons to increase Crux Knight’s attack power.');

  if (has('Merlin, Memorite Vassal', "Merlin, Amethyst's Glow", 'Merlin, Brilliant Vestige'))
    main('sheen', 'Merlin · Sheen counters', text(/\bput\b[^.]*\bsheen counters?\b/i), 'Move sheen to Fractured Memories through ally kills or champion hits.', optional);
  if (has('Merlin, Memory Thief', 'Nico, Whiplash Allure')) {
    for (const name of ['Merlin, Memory Thief', 'Nico, Whiplash Allure']) {
      const card = present.get(name);
      if (card) main('floating-' + card.slug, name.split(',')[0] + ' · Floating Memory', floating(card),
        name.startsWith('Nico') ? 'Banish Floating Memory from your graveyard before a champion hit to build lash counters.' : 'Check both graveyards for Floating Memory before resting Memory Thief.', optional);
    }
  }
  if (has('Merlin, Kingslayer'))
    main('kingslayer', 'Merlin · Attack cards', attack, 'Attack on even level-counter turns for +2 power.', optional);
  if (has('Mordred, Burnished Avenger', 'Mordred, Flawless Blade', 'Mordred, Fated Luminary'))
    main('mordred', 'Mordred · Attack cards', attack, has('Mordred, Burnished Avenger') ? 'Use Glimpse to leave an attack on top for Burnished Avenger’s reveal.' : 'Use spent attack cards for Floating Memory.', { seen: has('Mordred, Burnished Avenger') ? 1 : 10 });
  if (has('Mordred, Aurelian Regent'))
    main('regent', 'Mordred · Luxem cards', c => c.element === 'LUXEM', 'Use the entry attack before a Luxem activation delevels Mordred.', optional);
  if (has('Polkhawk, Boisterous Riot'))
    main('ranger-ally', 'Polkhawk · Ranger allies', ally('RANGER'), 'With another Fire card in the lineage, activate a Ranger ally on the entry turn to start distant.', optional);
  if (has('Polkhawk, Bombastic Shot'))
    main('ranger-reaction', 'Polkhawk · Ranger Reactions', c => sub('RANGER')(c) && sub('REACTION')(c), 'Choose Ranger Reactions to use Bombastic Shot’s cost reduction.');

  if (has('Rai, Spellcrafter') && !has('Rai, Archmage', 'Rai, Mana Weaver'))
    main('starting-enlighten', 'Rai · Enlighten costs', text(/remove [^.]*enlighten counters?/i), 'Choose a way to spend Spellcrafter’s two starting enlighten counters.', optional);
  if (has('Rai, Archmage'))
    main('enlighten', 'Rai · Mage actions', c => type('ACTION')(c) && sub('MAGE')(c), 'Spread activations across turns. Only the first Mage action each turn adds enlighten.');
  if (has('Rai, Mana Weaver'))
    main('copy', 'Rai · Mage Spells', mageSpell, 'Save four enlighten counters and keep Mana Weaver awake to copy a Mage Spell.');
  if (has('Rai, Storm Seer'))
    main('storm', 'Rai · Arcane Mage Spells', c => mageSpell(c) && c.element === 'ARCANE', 'Banish Arcane Mage Spells for Storm Seer’s level bonus.');
  if (has('Silvie, Wilds Whisperer', 'Silvie, Loved by All') && !has('Silvie, With the Pack'))
    main('pack', 'Silvie · Animal or Beast allies', ally('ANIMAL', 'BEAST'), has('Silvie, Loved by All') ? 'Use Animal and Beast allies to protect Silvie with intercept.' : 'Activate an Animal or Beast ally on the entry turn for an extra buff counter.');
  if (has("Silvie, Earth's Tune"))
    main('tera-ally', 'Silvie · Tera Animals or Beasts', c => c.element === 'TERA' && ally('ANIMAL', 'BEAST')(c), 'Leave a qualifying ally in Main for Earth’s Tune to find.');
  if (has('Silvie, Slime Sovereign'))
    main('slime', 'Silvie · Slime allies', ally('SLIME'), 'Save a Slime ally for the entry turn to pay 2 less and gain two buff counters.');
  if (has('Tonoris, Genesis Aegis'))
    main('obelisks', 'Tonoris · Domains', type('DOMAIN'), 'Each domain in play lowers the activation cost of each Obelisk by 1.', optional);
  if (has('Tonoris, Lone Mercenary') && !has('Tonoris, Might of Humanity'))
    main('taunt', 'Tonoris · Defensive Reactions', sub('REACTION'), 'Keep reserve available for a Reaction while Lone Mercenary has taunt.', optional);
  if (has('Tonoris, Might of Humanity'))
    main('might', 'Tonoris · Attack cards', attack, 'Use the next attack on Might of Humanity’s entry turn for +3 power. A weapon also works.', optional);
  if (has("Tonoris, Creation's Will"))
    main('greatsword', 'Tonoris · Token summons', c => extractProducedTokens(c).size > 0, 'Replace a token summon with Aurousteel Greatswords when you need weapon power.');

  if (has('Tristan, Underhanded', 'Tristan, Hired Blade', 'Tristan, Grim Stalker', 'Tristan, Shadowdancer'))
    main('preparation', 'Tristan · Preparation sources', preparation, has('Tristan, Hired Blade') ? 'Reach two preparation counters for one draw or four for both before Hired Blade enters.' : 'Compare extra preparation sources with the counters Tristan supplies herself.', optional);
  if (has('Tristan, Shadowreaver'))
    material('reaver', 'Tristan · Other level 3 champions', c => type('CHAMPION')(c) && c.level === 3 && c.name !== 'Tristan, Shadowreaver', 'Check lineage requirements before a same-level shift for two draws.', 1, true);
  if (has('Tristan, Ascendant Shadow'))
    main('shadow', 'Tristan · Attack cards', attack, 'Keep attack cards for Ascendant Shadow’s On Hit ability if Tristan is an Ascendant.', optional);
  if (has('Vanitas, Dominus Rex'))
    main('dominus', 'Vanitas · Attack cards', attack, 'Deal champion damage before activating Dominus Rex. Each 3 damage your champion deals to other champions this turn saves 1.', optional);
  if (has('Vanitas, Convergent Ruin'))
    main('unarmed', 'Vanitas · Spells', sub('SPELL'), 'Activate Spells before Convergent Ruin’s next unarmed attack to build power.');
  if (has('Zander, Prepared Scout', "Zander, Corhazi's Chosen"))
    main('prep-payoff', 'Zander · Preparation effects', text(/\b(?:remove|spend)\b[^.]*preparation counters?/i), 'Reserve the entry preparation counter for an effect that spends it.', optional);
  if (has('Zander, Always Watching'))
    main('watching', 'Zander · Attack cards', attack, 'Attack rested units to use Always Watching’s +1 power.', optional);
  if (has('Zander, Deft Executor'))
    main('executor', 'Zander · Assassin actions or attacks', c => sub('ASSASSIN')(c) && (attack(c) || type('ACTION')(c)), 'Put an eligible card in your graveyard before Deft Executor enters.');
  if (has('Zander, Blinding Steel'))
    main('steel', 'Zander · Luxem cards', c => c.element === 'LUXEM', 'Keep Luxem cards in memory for Blinding Steel’s recollection reveal.', optional);
  return rules;
}
