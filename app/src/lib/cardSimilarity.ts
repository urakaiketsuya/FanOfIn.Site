import { mechanics, sharedPatterns } from "./cardMechanics";
import type { Card, CardCost } from "@gatcg/shared";

import { summonedTokenNames, normalizeEffectTemplate, templateKey, MIN_TEMPLATE_LENGTH, NUMBER_WORD_RE } from "@gatcg/shared";

/**
 * Cards sharing the same type/subtype set and the same effect text once numbers are normalized
 * away – e.g. "Floating Memory (...banish this card...to pay for #...)" matches regardless of
 * whether the real card says "1" or "2". Deliberately doesn't try to rank or declare a winner:
 * spot-checked against real data before building this (see the plan doc / commit message) and
 * found genuine cost/stat tradeoffs released the same day, plus large families of intentional
 * per-element design parallels (16 different Spirit cards sharing one template) – an automated
 * "X is strictly better" verdict would be wrong often enough that this stays a comparison, not a
 * judgment.
 */
export function similarCards(card: Card, catalog: Card[]): Card[] {
  const key = templateKey(card);
  if (!key) return [];
  return catalog.filter((c) => c.uuid !== card.uuid && templateKey(c) === key);
}

/** Where a conditional bonus clause begins – "**Class Bonus:**", "**Merlin Bonus**", "[Element
 * Bonus]", etc. (a per-class/champion/element clause tacked onto the base effect) – everything
 * before this point is the effect's unconditional "core." */
const BONUS_CLAUSE_RE = /(\*\*[A-Za-z][\w' ]* Bonus:?\*\*|\[[A-Za-z][\w' ]* Bonus\])/i;

/** Italicized reminder text clarifying a bonus clause's condition, e.g. "*(Apply this effect only
 * if your champion's class matches this card's class.)*" – flavor text, not part of the effect. */
const REMINDER_TEXT_RE = /\*\([^)]*\)\*/g;

function normalizeCoreEffect(effectRaw: string | null): string {
  if (!effectRaw) return "";
  const marker = BONUS_CLAUSE_RE.exec(effectRaw);
  const core = marker ? effectRaw.slice(0, marker.index) : effectRaw;
  return core
    .replace(REMINDER_TEXT_RE, "")
    .replace(/\*\*/g, "")
    .replace(/\d+/g, "#")
    .replace(NUMBER_WORD_RE, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Cards whose core effect – everything before any conditional class/champion/element "Bonus"
 * clause, with reminder text and numbers normalized away – is textually identical, regardless of
 * type, subtype, or cost. Looser than `similarCards` above (which requires the *entire* template,
 * bonus clause included, plus a matching type/subtype set): this catches cards that do the same
 * base thing but differ in a class-specific bonus or a type/subtype detail – e.g. Creative Tinder
 * ("Draw two cards, then discard a card.") and Creative Shock (the same core line plus a Fire Class
 * Bonus) share a core-effect key despite Shock also carrying a MAGE subtype Tinder lacks. Verified
 * against the real 2,495-card corpus: 51 groups / 181 cards share a core-effect key this way – a
 * comparable size to `similarCards`'s own groups, so this reads as a real signal, not noise.
 *
 * Deliberately reads `card.effect` here, never `effect_raw` (unlike `similarCards`'s full-template
 * match, which doesn't care which one it reads as long as it's consistent): `effect_raw` is plain
 * text with no `**Bonus:**`/`*(...)*` markup at all on the live catalog (only the bold `effect`
 * field carries it, confirmed against real synced card records), so `BONUS_CLAUSE_RE` would never
 * find the split point on `effect_raw` and every bonus clause would stay glued to the core text.
 */
export function sameCoreEffectCards(card: Card, catalog: Card[]): Card[] {
  const key = normalizeCoreEffect(card.effect);
  if (key.length < MIN_TEMPLATE_LENGTH) return [];
  return catalog.filter((c) => c.uuid !== card.uuid && normalizeCoreEffect(c.effect) === key);
}

export interface SimilarEffectCards {
  exact: Card[];
  core: Card[];
  concept: SimilarConceptCard[];
  attributes?: Card[];
}

export interface SimilarConceptCard {
  card: Card;
  sharedConcepts: EffectConcept[];
}

export interface EffectConcept {
  id: string;
  label: string;
}

const EFFECT_CONCEPTS: readonly (EffectConcept & { pattern: RegExp })[] = [
  { id: "draw", label: "Draw cards", pattern: /\bdraw(?:s|n)?\b/i },
  { id: "damage", label: "Deal damage", pattern: /\bdeal(?:s|t)?\b[^.\n]{0,45}\bdamage\b/i },
  { id: "recover", label: "Recover", pattern: /\brecover\b/i },
  { id: "banish", label: "Banish", pattern: /\bbanish(?:ed|es|ing)?\b/i },
  { id: "negate", label: "Negate", pattern: /\bnegat(?:e|ed|es|ing)\b/i },
  { id: "glimpse", label: "Glimpse", pattern: /\bglimpse\b/i },
  { id: "memory", label: "Memory", pattern: /\bmemory\b/i },
  { id: "graveyard", label: "Graveyard", pattern: /\bgraveyard\b/i },
  { id: "token", label: "Create tokens", pattern: /\b(?:summon|create|put onto the field)\b[^.\n]{0,55}\btoken(?:s)?\b/i },
  { id: "counter", label: "Add counters", pattern: /\bput\b[^.\n]{0,55}\bcounter(?:s)?\b/i },
  { id: "cost", label: "Reduce costs", pattern: /\bcosts?\b[^.\n]{0,35}\bless\b/i },
  { id: "materialize", label: "Materialize", pattern: /\bmaterialize\b/i },
  { id: "power", label: "Increase power", pattern: /(?:\bgets?\b|\bgain(?:s)?\b)[^.\n]{0,35}\+\s*\d+\s*(?:\[power\]|power)/i },
  { id: "protection", label: "Protection", pattern: /\b(?:spellshroud|immortality|prevent|can't be targeted)\b/i },
];

export function effectConcepts(card: Card): EffectConcept[] {
  return conceptsIn(card.effect ?? card.effect_raw ?? "");
}

function conceptsIn(effect: string): EffectConcept[] {
  return EFFECT_CONCEPTS.filter((concept) => concept.pattern.test(effect)).map(({ id, label }) => ({ id, label }));
}

// A keyword's reminder can describe several unrelated operations. Match the
// keyword itself instead of treating each operation as a separate ability.
const KEYWORD_CONCEPTS = [
  "Floating Memory", "Efficiency", "Renewable", "Agility", "Time is distorted",
  "Static counters", "Suppress", "Preserved", "Kindle", "Bulwark",
].map((label) => ({
  id: label.toLowerCase().replaceAll(" ", "-"),
  label,
  pattern: new RegExp(`\\b${label}\\b`, "i"),
}));

function explicitConcepts(card: Card): EffectConcept[] {
  const text = plainRules(rulesText(card)).replace(/\(As long as this unit is distant,[^)]*\)/gi, "");
  const concepts = conceptsIn(text.replace(/\bfloating memory\b/gi, ""));
  for (const { id, label, pattern } of KEYWORD_CONCEPTS) {
    if (pattern.test(text)) concepts.push({ id, label });
  }
  return concepts;
}

// Only consult these narrower mechanics for empty results. Adding them to EFFECT_CONCEPTS
// would raise the overlap threshold for cards that already match on a single concept.
const FALLBACK_MECHANICS = [
  "Intercept", "Vigor", "Taunt", "Stealth", "True Sight", "Ambush", "Distant",
  "Ranged", "Retort", "Pride", "Critical", "Fast Activation", "Ally Link",
  "Gather", "Prepare", "Scavenge", "Empower", "Starcalling", "Ephemerate",
  "Command Chessman", "Aethercalling", "Preserve", "Cleave", "Unblockable", "Reservable", "Ephemeral",
].map((label) => ({
  id: label.toLowerCase().replaceAll(" ", "-"),
  label,
  pattern: new RegExp(`\\*\\*${label}(?: (?:\\d+|X))?(?: —)?\\*\\*`, "i"),
}));

const FALLBACK_ACTIONS = [
  { id: "imbue", label: "Imbue", pattern: /\bimbue(?:d)?\b/i },
  { id: "foster", label: "Foster", pattern: /\bfoster(?:ed)?\b/i },
  { id: "buff", label: "Buff counters", pattern: /\bbuff counters?\b/i },
  { id: "rest", label: "Rest a target", pattern: /\brest target\b/i },
  { id: "wake", label: "Wake up", pattern: /\bwake up (?:target|your|that|all|each|another|CARDNAME)\b/i },
  { id: "bounce", label: "Return to hand", pattern: /\breturn target [^.\n]{1,55}to (?:its owner['’]s|your) hand\b/i },
  { id: "destroy-phantasia", label: "Destroy phantasias", pattern: /\bdestroy target phantasia\b/i },
  { id: "destroy-item", label: "Destroy items", pattern: /\bdestroy target item\b/i },
  { id: "destroy-ally", label: "Destroy allies", pattern: /\bdestroy target ally\b/i },
  { id: "reduce-power", label: "Reduce power", pattern: /-\d+\s*\[power\]/i },
  { id: "reduce-life", label: "Reduce life", pattern: /-\d+\s*\[life\]/i },
  { id: "increase-life", label: "Increase life", pattern: /\+\d+\s*\[life\]/i },
  { id: "increase-level", label: "Increase level", pattern: /\+\d+ level\b/i },
  { id: "recover", label: "Recover", pattern: /\brecovers?\b/i },
];

function rulesText(card: Card): string {
  return (card.effect ?? card.effect_raw ?? "").replace(/\*\([^)]*\)\s*\*/g, "");
}

function fallbackConcepts(card: Card): EffectConcept[] {
  const text = rulesText(card);
  const plain = text.replace(/\*\*/g, "");
  return [
    ...FALLBACK_MECHANICS.filter(({ pattern }) => pattern.test(text)),
    ...FALLBACK_ACTIONS.filter(({ pattern }) => pattern.test(plain)),
  ].map(({ id, label }) => ({ id, label }));
}

// Last resort: specific rules shared across card types. Avoid generic triggers,
// play restrictions (e.g. Level Locked), and zone mentions on their own.
const CROSS_TYPE_KEYWORDS = new Set([
  "aethercalling", "starcalling", "scavenge", "ranged", "distant", "reservable", "intercept", "taunt",
]);

const SHARED_RULES: readonly [string, RegExp][] = [
  ["Remove non-damage counters", /(?:non-damage counter[^.]+\.\s*remove X of those counters from that|remove a (?:preparation|level) counter from target) champion/i],
  ["Add a type", /\bbecomes? an? [^.\n]{1,40}in addition to its other types/i],
  ["Grant ranged", /(?:have|gain|gains) ranged\b/i],
  ["Grant distant", /(?:becomes?|gain|gains|have) distant\b/i],
  ["Variable ranged", /ranged \d+\+X/i],
  ["Additional champion class", /your champion is an? \w+ class in addition/i],
  ["Enable elements", /\belements? (?:is|are) enabled for you/i],
  ["Ignore elemental requirements", /\bignore [^.\n]{0,40}elemental requirements?/i],
  ["Activate from material deck", /activate this card from your material deck/i],
  ["Materialize from deck", /\bmaterialize [^.\n]{1,60}from your material deck/i],
  ["Return to material deck", /\breturn [^.\n]{1,65}to [^.\n]{1,20}material deck/i],
  ["Put under lineage", /bottom of [^.\n]{1,40}lineage/i],
  ["Level up champion", /\blevel up your champion/i],
  ["Reduce level", /-\d+ levels?\b/i],
  ["Select from top cards", /\blook at the top [^.\n]{1,20} cards of your deck\.\s*you may reveal/i],
  ["Reveal until a match", /reveal cards from the top of your deck until/i],
  ["Put into play from hand", /from your hand onto the field/i],
  ["Return ally to hand", /return [^.\n]{0,30}target ally[^.\n]{0,35}to its owner['’]s hand/i],
  ["Player sacrifices an ally", /sacrifices an ally\b/i],
  ["Remove enlighten counters", /remove \w+ enlighten counters?/i],
  ["Lose all abilities", /\bloses? all abilities/i],
  ["Increase activation costs", /\bcosts? \(?\d+\)? more to activate/i],
  ["Restrict attack declarations", /can['’]t declare attacks/i],
  ["Prevent retaliation", /can['’]t be retaliated/i],
  ["Attack with weapons", /can attack using/i],
  ["Additional attack", /declare an additional attack/i],
  ["Wake the attacker", /wake up the attacker/i],
  ["Force an attack", /must attack\b/i],
  ["Cannot attack", /CARDNAME can['’]t attack/i],
  ["Unpreventable damage", /damage [^.\n]{0,50}(?:unpreventable|can['’]t be prevented)/i],
  ["Prevent damage", /\bprevent (?:the next|all) [^.\n]{0,40}damage/i],
  ["Variable power bonus", /\+X\s*(?:\[power\]|power)/i],
  ["Power in intent", /enter the intent with \+\d+\s*\[power\]/i],
  ["Power bonus", /gets? \+\d+\s*\[power\]/i],
  ["Destroy phantasias", /destroy (?:all|(?:up to \w+ )?target) phantasias?\b/i],
  ["Destroy allies", /destroy (?:all allies|(?:that|target) ally)\b/i],
  ["Destroy domains", /destroy (?:all|(?:up to \w+ )?target) domains?\b/i],
  ["Destroy non-champion objects", /destroy (?:\w+ )?target non-champion objects?/i],
  ["Copy an activation", /\bcopy (?:that|target [^.\n]{0,35}) activation/i],
  ["Copy in intent", /copy [^.\n]{0,50}intent/i],
  ["Change current direction", /change the direction of your (?:Shifting Currents|CARDNAME)/i],
  ["Shifting Currents", /\bShifting Currents\b/i],
  ["Crowd's Favor", /crowd['’]s favor/i],
  ["Sheen counters", /\bsheen counters?/i],
  ["Mark an object", /becomes? marked/i],
  ["Summon Flowerbuds", /summons? \w+ Flowerbud tokens?/i],
  ["Load a gun", /\bload [^.\n]{1,60}into target unloaded gun/i],
  ["Activate from banishment", /activate (?:target [^.\n]{1,45}in|this card from) your banishment/i],
  ["End phase sacrifice", /beginning of your end phase, sacrifice CARDNAME/i],
  ["Return banished cards to material deck", /from \w+ banishment into [^.\n]{1,20}material deck/i],
  ["Modify cards in graveyards", /cards in graveyards (?:lose|are)/i],
  ["Generate cards", /\bgenerate\b/i],
  ["Spend preparation counters", /remove a preparation counter/i],
  ["Prevent interception", /can['’]t be intercepted/i],
  ["Rest an ally", /rest (?:that|target) ally/i],
  ["Empower", /\bempower (?:\d+|X)/i],
  ["Hindered", /\bhindered\b/i],
  ["Multistrike", /\bmultistrike\b/i],
  ["Omnishroud", /\bomnishroud\b/i],
  ["Foster", /\bfoster(?:ed)?\b/i],
  ["Reduce power", /-\d+\s*\[power\]/i],
  ["Reduce life", /-\d+\s*\[life\]/i],
  ["Increase life", /\+\d+\s*\[life\]/i],
  ["Increase level", /\+\d+ level\b/i],
  ["Wake a target", /wake up (?:another )?target\b/i],
];

function plainRules(text: string): string {
  return text.replace(/\*\*|\uFFF0/g, "");
}

function sharedRules(card: Card, crossType = false): EffectConcept[] {
  const text = rulesText(card);
  const plain = plainRules(text);
  const rules = SHARED_RULES.filter(([, pattern]) => pattern.test(plain)).map(([label]) => ({
    id: label.toLowerCase().replaceAll(" ", "-"), label,
  }));
  // Catalog markup can group several keywords under one pair of bold markers.
  const keywords = text.replace(/\*\*([^*]+)\*\*/g, (_, group: string) =>
    "**" + group.trim().replace(/,\s*/g, "**, **").replace(/\d+\+X\b/gi, "X") + "**");
  for (const { id, label, pattern } of FALLBACK_MECHANICS) {
    if (crossType && !CROSS_TYPE_KEYWORDS.has(id)) continue;
    if (id !== "empower" && pattern.test(keywords)) rules.push({ id, label });
  }
  return rules;
}

function fallbackMatches(card: Card, catalog: Card[]): SimilarConceptCard[] {
  const primaryTypes = card.types.filter((type) => !["UNLOCKABLE", "UNIQUE", "TOKEN", "REGALIA"].includes(type));
  const sameType = (candidate: Card) => candidate.types.some((type) => primaryTypes.includes(type));

  function find(extract: (input: Card, crossType: boolean) => EffectConcept[], requireType: boolean): SimilarConceptCard[] {
    const ids = new Set(extract(card, false).map(({ id }) => id));
    if (!ids.size) return [];
    return catalog.flatMap((candidate): SimilarConceptCard[] => {
      if (candidate.uuid === card.uuid || (requireType && !sameType(candidate))) return [];
      const sharedConcepts = extract(candidate, !sameType(candidate)).filter(({ id }) => ids.has(id));
      return sharedConcepts.length ? [{ card: candidate, sharedConcepts }] : [];
    });
  }

  const previous = find(fallbackConcepts, true);
  if (previous.length) return previous;
  const related = find(sharedRules, false);
  const peers = related.filter(({ card }) => sameType(card));
  const pool = peers.length ? peers : related;
  const strongest = pool.reduce((max, match) => Math.max(max, match.sharedConcepts.length), 0);
  return pool.filter((match) => match.sharedConcepts.length === strongest);
}

// Textless cards have no effect to compare. Keep token, regalia and hybrid
// identities intact, and never count missing stats as matching zeroes.
function attributeMatches(card: Card, catalog: Card[]): Card[] {
  if (!card.cost) return [];
  const cost = numericCost(card.cost);
  if (cost === null || !card.types.length) return [];
  const stats = ["power", "life", "durability"] as const;
  const peers = catalog.flatMap((other) => {
    if (other.uuid === card.uuid || other.types.length !== card.types.length ||
        !card.types.every((type) => other.types.includes(type)) || other.cost?.type !== card.cost.type) return [];
    const price = numericCost(other.cost);
    if (price === null || Math.abs(price - cost) > 1) return [];
    const sameElement = card.element === other.element;
    const sameClass = card.classes.some((name) => other.classes.includes(name));
    const sharedSubtype = card.subtypes.some((name) => !card.classes.includes(name) && other.subtypes.includes(name));
    if (stats.some((key) => (card[key] == null) !== (other[key] == null))) return [];
    if (stats.every((key) => card[key] == null) && !(sameClass && sameElement && price === cost)) return [];
    const diff = statDiff(card, other);
    let distance = 0;
    for (const key of stats) {
      if (card[key] == null) continue;
      const delta = diff[key];
      if (delta === null || Math.abs(delta) > 2) return [];
      distance += Math.abs(delta);
    }
    if (distance > 3 || (distance > 0 && !sameClass && !sharedSubtype && !sameElement && price !== cost)) return [];
    // A cost step weighs as much as two stat points. Break ties by affinity.
    const score = 2 * Math.abs(price - cost) + distance;
    const affinity = Number(sameElement) + Number(sameClass) + Number(sharedSubtype) +
      Number(!other.effect?.trim() && !other.effect_raw?.trim());
    return [{ other, score, affinity }];
  });
  return peers.sort((a, b) => a.score - b.score || b.affinity - a.affinity || a.other.name.localeCompare(b.other.name))
    .slice(0, 6).map(({ other }) => other);
}

// Compare adjacent words so "draw, then discard" carries more information than
// "draw" alone. Ignore quantities, reminder text and common trigger headings.
function effectPhrases(card: Card): Set<string> {
  const words = normalizeEffectTemplate(rulesText(card))
    .replace(/\[[^\]]+ bonus\]|\bon (?:enter|attack|hit|kill|destroy):/g, "")
    .replace(/\b(?:if you do|you may|as an additional cost to activate this card)\b/g, "")
    .replace(/\bcards\b/g, "card")
    .match(/[a-z]+/g) ?? [];
  return new Set(words.slice(1).map((word, i) => words[i] + " " + word));
}

function rankConcepts(card: Card, matches: SimilarConceptCard[]): SimilarConceptCard[] {
  if (matches.length < 2) return matches;
  const source = effectPhrases(card);
  const plain = plainRules(rulesText(card));
  const specificRules = SHARED_RULES.filter(([, pattern]) => pattern.test(plain));
  const cost = card.cost && numericCost(card.cost);
  const ranked = matches.map((match) => {
    const other = match.card;
    const phrases = effectPhrases(other);
    let overlap = 0;
    for (const phrase of phrases) if (source.has(phrase)) overlap++;
    // Dice similarity keeps long effects from winning by word count alone.
    const similarity = (2 * overlap) / Math.max(1, source.size + phrases.size);
    const sameType = card.types.length === other.types.length && card.types.every((type) => other.types.includes(type));
    const sameClass = card.classes?.some((name) => other.classes?.includes(name));
    const sameElement = card.element && card.element === other.element;
    const sameCost = cost != null && card.cost.type === other.cost?.type && cost === numericCost(other.cost);
    const affinity = (sameType ? 3 : 0) + (sameClass ? 1 : 0) + (sameElement ? 1 : 0) + (sameCost ? 1 : 0);
    // Reward a shared action (e.g. leveling up), even across different card types.
    // Cap this bonus so overlapping rules cannot stack.
    const candidateText = plainRules(rulesText(other));
    const sameAction = specificRules.some(([, pattern]) => pattern.test(candidateText));
    return { match, score: 10 * similarity + affinity + (sameAction ? 3 : 0) };
  });
  // Only narrow lists larger than the initial page. Keep close ties, including
  // equally strong matches beyond the first page, without an arbitrary top-N cut.
  let visible = ranked;
  if (ranked.length > 12) {
    const strength = ({ match, score }: typeof ranked[number]) => score + 2 * (match.sharedConcepts.length - 1);
    const best = ranked.reduce((max, item) => Math.max(max, strength(item)), 0);
    visible = ranked.filter((item) => strength(item) >= best * 0.7);
  }
  return visible.sort((a, b) =>
    b.match.sharedConcepts.length - a.match.sharedConcepts.length ||
    b.score - a.score ||
    a.match.card.name.localeCompare(b.match.card.name) ||
    a.match.card.uuid.localeCompare(b.match.card.uuid),
  ).map(({ match }) => match);
}

// Only revisit crowded lists. Distinctive actions can connect card types even
// when a second, unrelated concept prevented them from qualifying initially.
const DISTINCT_ACTIONS: readonly [string, RegExp][] = [
  ["Restrict draws", /\b(?:can['’]t|cannot) draw (?:cards|more than)\b/i],
  ["Banish self on resolution", /(?:^|[.\n])\s*banish cardname\./i],
  ["Banish instead of entering graveyard", /\bwould enter [^.\n]{0,40}graveyard[^.\n]{0,65}banish (?:it|them) instead/i],
  ["Damage the attacker", /\bdamage to the attacker\b/i],
  ["Each player draws", /\beach player draws\b/i],
  ["Opponents draw", /\b(?:each|target|that) opponent draws\b/i],
  ["Draw then discard", /\bdraw [^.\n]{0,30}cards?[, .]+(?:then )?discard\b/i],
  ["Draw seven on entry", /\bon enter:\s*draw seven cards\b/i],
  ["Draw on entry", /\bon enter:\s*(?:you may )?draw (?:a|one|two|three) cards?\b/i],
  ["Draw on hit", /\bon (?:champion )?hit:\s*(?:you may )?draw\b/i],
  ["Scaling cost reduction", /\bcosts? [^.\n]{1,20}less to activate for each\b/i],
  ["Amplify damage", /\btakes that much damage plus\b/i],
  ["Gain control", /\bgain control of target\b/i],
  ["Remove temporary damage", /\bremove (?:all|\w+) temporary damage from\b/i],
  ["Change targets", /\bchoose new targets? for\b/i],
  ["Swap power and life", /\bswitch the power and life\b/i],
  ["Grant distant to an ally", /\btarget [^.\n]{0,25}ally (?:gains|becomes) distant\b/i],
];

const SPECIFIC_EFFECTS: readonly [string, RegExp][] = [
  ["Prevent non-combat damage", /\b(?:prevent [^.\n]{1,30}non-combat damage|non-combat damage[^.\n]{0,50}prevent)\b/i],
  ["Prevent combat damage", /\bprevent [^.\n]{1,30} combat damage\b/i],
  ["Deploy regalia or weapons by cost", /\b(?:choose|put) [^.\n]{1,45}(?:regalia|weapon) cards? with memory cost \d+ or less [^.\n]{0,65}onto the field/i],
  ["Grant distant to an ally", /\btarget [^.\n]{0,25}ally (?:you control )?(?:gains|becomes) distant\b/i],
  ["Create token copies", /\b(?:summon|create)s? [^.\n]{0,30}token cop(?:y|ies) of\b/i],
  ["Deck to graveyard", /\bput the top [^.\n]{0,20}cards? of your deck into your graveyard\b/i],
  ["Graveyard to field", /\b(?:return|put) [^.\n]{1,60}from [^.\n]{1,25}graveyard (?:to|onto) the field\b/i],
  ["Graveyard to hand", /\b(?:return|put) [^.\n]{1,60}from [^.\n]{1,25}graveyard to (?:your|its owner['’]s) hand\b/i],
  ["Inspect opponent's memory", /\blook at [^.\n]{0,16}opponent['’]s (?:hand and )?memory\b/i],
  ["Reveal from memory", /\breveal [^.\n]{1,60}(?:from|in) your memory\b/i],
  ["Return to memory", /\breturn [^.\n]{1,55}to (?:its owner['’]s|your) memory\b/i],
  ["Group stealth", /\b(?:all allies|(?:allies|units) you control) (?:gain|have) stealth\b/i],
  ["Grant immortality", /\b(?:allies you control gain|(?:ally|unit) gains) immortality\b/i],
  ["Extra cost to attack this card", /\bcan['’]t declare attacks targeting cardname unless they pay\b/i],
];

// Broader distinctions only narrow existing candidates.
const ACTION_DETAILS: readonly [string, RegExp][] = [
  ["Power on attack", /\bon attack:[^.\n]{0,85}gets? \+\d+\s*\[power\]/i],
  ["Power on entry", /\bon enter:[^.\n]{0,85}gets? \+\d+\s*\[power\]/i],
  ["Power for this turn", /\+\d+\s*\[power\] until end of turn/i],
  ["Boost own power", /\bcardname gets? \+\d+\s*\[power\]/i],
  ["Boost an ally", /\btarget [^.\n]{0,25}ally gets? \+\d+\s*\[power\]/i],
  ["Boost an attack", /\b(?:this|target) attack gets? \+\d+\s*\[power\]/i],
  ["Damage a champion", /\bdamage to (?:target|each) champion\b/i],
  ["Damage an ally", /\bdamage to (?:target|each) ally\b/i],
  ["Damage a unit", /\bdamage to target unit\b/i],
  ["Damage all units", /\bdamage to all units\b/i],
  ["Banish as cost", /\bbanish cardname\s*:/i],
  ["Banish from graveyard", /\bbanish [^.\n]{1,45}from (?:your|a|any) graveyard\b/i],
  ["Banish from hand", /\bbanish [^.\n]{1,45}from (?:your )?hand\b/i],
  ["Draw multiple cards", /\bdraw (?:two|three|four|five|[2-9]) cards\b/i],
  ["Draw into memory", /\bdraws? [^.\n]{1,25}cards? into (?:your|their) memory\b/i],
  ["Prevent damage", /\bprevent (?:the next|all) [^.\n]{0,40}damage/i],
  ["Spellshroud", /\bspellshroud\b/i],
  ["Immortality", /\bimmortality\b/i],
];

type DetailPass = "distinctive" | "related" | "specific";

function actionDetails(card: Card, pass: DetailPass): string[] {
  const text = rulesText(card)
    .replaceAll(card.name + " gets", "CARDNAME gets")
    .replaceAll("Banish " + card.name + ":", "Banish CARDNAME:")
    .replaceAll("Banish " + card.name + ".", "Banish CARDNAME.")
    .replaceAll("on " + card.name, "on CARDNAME");
  const plain = plainRules(text);
  if (pass === "specific") {
    const normalized = plain.replaceAll("targeting " + card.name, "targeting CARDNAME");
    const labels = SPECIFIC_EFFECTS.filter(([, pattern]) => pattern.test(normalized)).map(([label]) => label);
    for (const name of summonedTokenNames(plain)) labels.push("Summon " + name + " tokens");
    return [...new Set(labels)];
  }
  const patterns = pass === "distinctive" ? DISTINCT_ACTIONS : ACTION_DETAILS;
  const labels = patterns.filter(([, pattern]) => pattern.test(plain)).map(([label]) => label);
  if (pass === "distinctive") {
    // Match the counter being placed, never one removed earlier in the sentence.
    for (const [, kind, target] of text.matchAll(/\bput [^.\n,]{0,32}?\*\*([a-z][\w -]+)\*\* counters? on ([^.\n,]+)/gi)) {
      const recipient = /^cardname\b/i.test(target) ? " to self"
        : /^each\b/i.test(target) ? " to multiple targets"
        : /\b(?:ally|allies)\b/i.test(target) ? " to allies" : "";
      labels.push("Add " + kind.toLowerCase() + " counters" + recipient);
    }
  }
  return [...new Set(labels)];
}

function refineCrowdedList(
  card: Card, matches: SimilarConceptCard[], catalog: Card[], excluded: Set<string>,
  passes: DetailPass[],
) {
  if (matches.length <= 12) return matches;
  const previous = new Map(matches.map((match) => [match.card.uuid, match]));
  for (const pass of passes) {
    const source = new Set(actionDetails(card, pass));
    if (!source.size) continue;
    const candidates = pass === "related" ? matches.map((match) => match.card) : catalog;
    const refined: SimilarConceptCard[] = [];
    for (const candidate of candidates) {
      if (excluded.has(candidate.uuid)) continue;
      const sharedConcepts = actionDetails(candidate, pass)
        .filter((label) => source.has(label))
        .map((label) => ({ id: label.toLowerCase().replaceAll(" ", "-"), label }));
      if (!sharedConcepts.length) continue;
      // Keep evidence for other shared mechanics. A specific match should
      // outrank an otherwise equal candidate that shares only the detail.
      const original = previous.get(candidate.uuid);
      const ids = new Set(sharedConcepts.map((concept) => concept.id));
      for (const concept of original?.sharedConcepts ?? []) {
        if (!ids.has(concept.id)) sharedConcepts.push(concept);
      }
      refined.push({ card: candidate, sharedConcepts });
    }
    if (refined.length) return rankConcepts(card, refined);
  }
  return matches;
}

// A modifier can appear in a different ability from the main action. Scope
// conditions to its own sentence so a later Class Bonus cannot leak into it.
const MODIFIER_CONDITIONS: readonly [string, RegExp][] = [
  ["level", /\[level \d+/i],
  ["damage", /\[damage \d+/i],
  ["per", /\bfor each\b/i],
  ["rest", /\[rest\]/i],
  ["attacking", /\bis attacking\b/i],
  ["attack", /\bon attack:/i],
  ["enter", /\bon enter:/i],
  ["hit", /\bon (?:champion |ally )?hit:/i],
  ["control", /\bas long as you control\b/i],
  ["omens", /\bomens?\b/i],
  ["continuous", /\bas long as\b/i],
  ["trigger", /\bwhenever\b/i],
  ["phase", /\bat the beginning of\b/i],
  ["conditional", /\bif\b/i],
  ["class", /\[class bonus\]/i],
  ["bonus", /\[[^\]]+ bonus\]/i],
];

// Separate what the action does from when it happens. A matching trigger
// alone should never pair unrelated actions.
type ContextPass = "actions" | "protection-and-keywords";

function actionContext(card: Card, pass: ContextPass) {
  const text = plainRules(rulesText(card)).replaceAll(card.name, () => "CARDNAME").toLowerCase();
  const clauses = text.split(/[.\n]/);
  const roles = new Set<string>();
  const details = new Set<string>();
  for (const clause of clauses) {
    const trigger = /\bon (?:death|leave|foster|kill)\b/.exec(clause)?.[0] ??
      MODIFIER_CONDITIONS.find(([, pattern]) => pattern.test(clause))?.[0] ?? "base";
    function record(role: string, detail: string) {
      roles.add(role);
      details.add(role + ":" + trigger);
      details.add(role + ":" + detail);
    }

    if (pass === "protection-and-keywords") {
      if (/\bprevent\b/.test(clause) && /\bdamage\b/.test(clause)) {
        const type = /non-combat damage/.test(clause) ? "non-combat" : /combat damage/.test(clause) ? "combat" : "any";
        const target = /\b(your champion|target unit|target ally|target object|cardname)\b/.exec(clause)?.[1];
        if (target) record("prevent:" + target, type);
        roles.add("prevent-type:" + type);
      }

      const distant = /\b(cardname|your champion|target [^,]{0,24}?(?:ally|unit)(?: you control)?) becomes distant\b/.exec(clause);
      if (distant) record("distant:" + (distant[1].startsWith("target") ? "target" : distant[1]), "grant");
      const life = /\b(cardname|target ally|your champion|linked ally|that ally) gets \+(\d+)\s*\[life\]/.exec(clause);
      if (life) record("life:" + life[1], life[2]);

      const keyword = /^(?:\[(?:class|element) bonus\]\s*)?(stealth|taunt|vigor|intercept|ranged|retort|pride|reservable|fast activation)\b\s*(\d+)?/.exec(clause.trim());
      if (keyword) record("keyword:" + keyword[1], keyword[2] ?? "unscaled");
      continue;
    }

    const damage = /\bdeals? .{0,45}?damage to (.{1,48})/.exec(clause)?.[1];
    if (damage) {
      const target = /\b(champions?|allies|ally|units?|attacker|defender)\b/.exec(damage);
      const group = /^(?:each|all)\b/.test(damage) ? "group" : "single";
      const amount = /equal to|\b(?:x|lv|amount)\b|for each/.test(clause) ? "variable" : "fixed";
      if (target) {
        const recipient = target[1] === "allies" ? "ally" : target[1].replace(/s$/, "");
        record("damage:" + group + ":" + recipient, amount);
      }
    }

    const draw = /\bdraws? (a|one|two|three|four|five|six|seven|x|\d+) cards?\b/.exec(clause);
    if (draw && !/can['’]t draw|cannot draw/.test(clause)) {
      const recipient = /\b(controller|opponent|player) draws\b/.exec(clause)?.[1] ?? "self";
      const destination = /into (?:your|their) memory/.test(clause) ? "memory" : "hand";
      const amount = /for each/.test(clause) ? "scaled" : /^(a|one|1)$/.test(draw[1]) ? "single" : "multiple";
      record("draw:" + recipient + ":" + destination, amount);
    }

    const banish = /\bbanish(?:es)? (.+)/.exec(clause)?.[1];
    if (banish) {
      const object = banish.split(/[:,]|\b(?:if|unless|then)\b/)[0];
      const zone = /\b(?:from|in) (?:your |their |a |the |any |all )?(?:single )?(graveyards?|material deck|deck|hand|memory)\b/.exec(object)?.[1];
      const self = /^(?:cardname|this card)\b/.test(banish);
      const cost = /^[^,:]*:/.test(banish) || /as an additional cost|as you activate this card/.test(clause);
      const subject = self ? "self" : /^target /.test(banish) ? "target" : "other";
      const role = /^(?:them|it) instead/.test(object) ? "replacement" : zone?.replace(/s$/, "") ?? subject;
      record("banish:" + role + (cost ? ":cost" : ":effect"), subject);
    }

    const counter = /\bput [^,]{0,32}?\b([\w-]+) counters? on (.+)/.exec(clause);
    if (counter) {
      const target = /^(?:up to \w+ )?(cardname|your champion|target|each)\b/.exec(counter[2])?.[1];
      const spends = clauses.some((line) =>
        /\bremove\b/.test(line) && line.includes(" " + counter[1] + " counter"));
      if (target) record("counter:" + target, spends ? "spend" : "place");
      if (spends) roles.add("counter-spend");
      roles.add("counter-kind:" + counter[1]);
    }
  }
  return { roles, details };
}

function refineActions(card: Card, matches: SimilarConceptCard[], pass: ContextPass) {
  if (matches.length <= 12) return matches;
  const source = actionContext(card, pass);
  if (!source.roles.size) return matches;
  const scored = matches.map((match) => {
    const peer = actionContext(match.card, pass);
    const roles = [...peer.roles].filter((key) => source.roles.has(key)).length;
    const details = [...peer.details].filter((key) => source.details.has(key)).length;
    return { match, roles, details };
  });
  // Compare roles first, then their details. Keep all ties, including the
  // original list when there is no more specific evidence.
  const best = scored.reduce((a, b) => {
    if (a.roles !== b.roles) return a.roles > b.roles ? a : b;
    return a.details > b.details ? a : b;
  });
  return scored.filter((item) => item.roles === best.roles && item.details === best.details).map(({ match }) => match);
}

function modifierDetails(card: Card) {
  const conditions = new Set<string>();
  const amounts = new Set<string>();
  for (const clause of plainRules(rulesText(card)).split(/[.\n]/)) {
    if (!/\b(?:gets?|gains?|costs?|floating memory|draws?)\b/i.test(clause)) continue;
    const condition = MODIFIER_CONDITIONS.find(([, pattern]) => pattern.test(clause))?.[0] ?? "base";
    const power = /\b(?:gets?|gains?)[^,]{0,35}\+(\d+)\s*(?:\[power\]|power)/i.exec(clause);
    const cost = /\bcosts?\s+\(?(\d+)\)?\s+less to (activate|materialize)/i.exec(clause);
    if (power) {
      const duration = /until end of turn/i.test(clause) ? "turn" : "ongoing";
      const key = "power:" + condition + ":" + duration;
      conditions.add(key);
      amounts.add(key + ":" + power[1]);
    }
    if (cost) {
      const subject = /this ability costs/i.test(clause) ? "ability" : /this card costs/i.test(clause) ? "self" : "other";
      const key = "cost:" + subject + ":" + cost[2].toLowerCase() + ":" + condition;
      conditions.add(key);
      amounts.add(key + ":" + cost[1]);
    }
    if (/\bdraws? [^,]{1,25}cards? into (?:your|their) memory\b/i.test(clause)) {
      const key = "draw-memory:" + condition;
      conditions.add(key);
      const level = /\[level (\d+)/i.exec(clause);
      if (level) amounts.add(key + ":" + level[1]);
    }
    if (/\bfloating memory\b/i.test(clause)) {
      const role = /\bwith floating memory\b/i.test(clause) ? "reference"
        : /\busing floating memory\b/i.test(clause) ? "payment"
        : /\b(?:gains?|has|have) floating memory\b/i.test(clause) ? "grant"
        : condition;
      conditions.add("floating-memory:" + role);
    }
  }
  return { conditions, amounts };
}

function companionActions(card: Card): Set<string> {
  const actions = new Set(sharedRules(card).map(({ id }) => id));
  actions.delete("power-bonus");
  const text = plainRules(rulesText(card));
  if (/\bremove [^.\n]{1,35}counters? from/i.test(text)) actions.add("remove-counters");
  if (/\breturn [^.\n]{1,60}to (?:its owner['’]s|your) hand/i.test(text)) actions.add("return-to-hand");
  if (/\bdestroy (?:up to \w+ )?target/i.test(text)) actions.add("destroy-target");
  if (/\bdiscard [^.\n]{1,35}card/i.test(text)) actions.add("discard");
  return actions;
}

function refineModifiers(card: Card, matches: SimilarConceptCard[]): SimilarConceptCard[] {
  if (matches.length <= 12) return matches;
  const source = modifierDetails(card);
  if (!source.conditions.size) return matches;
  const peers = matches.map((match) => ({ match, ...modifierDetails(match.card) }));
  const similar = peers.filter(({ conditions }) => [...conditions].some((key) => source.conditions.has(key)));
  if (!similar.length) return matches;

  // Prefer a second shared action over merely having the same discount.
  const actions = companionActions(card);
  const related = actions.size ? similar.filter(({ match }) =>
    [...companionActions(match.card)].some((id) => actions.has(id))) : [];
  let selected = related.length ? related : similar;
  if (selected.length > 12 && source.amounts.size) {
    const equal = selected.filter(({ amounts }) => [...amounts].some((key) => source.amounts.has(key)));
    if (equal.length) selected = equal;
  }
  if (selected.length > 12 && card.element) {
    const sameElement = selected.filter(({ match }) => match.card.element === card.element);
    if (sameElement.length) selected = sameElement;
  }
  return selected.map(({ match }) => match);
}

/** Exact template siblings plus looser core-effect siblings, without repeating exact matches. */
function templateMatches(card: Card, catalog: Card[]) {
  const exact = similarCards(card, catalog);
  const exactIds = new Set(exact.map((candidate) => candidate.uuid));
  const core = sameCoreEffectCards(card, catalog).filter((candidate) => !exactIds.has(candidate.uuid));
  const excludedIds = new Set([card.uuid, ...exactIds, ...core.map((candidate) => candidate.uuid)]);
  return { exact, core, excludedIds };
}

export function effectRelatedCards(card: Card, catalog: Card[]): SimilarEffectCards {
  const { exact, core, excludedIds } = templateMatches(card, catalog);
  const patterns = mechanics(card).patterns;
  const concept = patterns.length === 0 ? [] : catalog.flatMap(candidate => {
    if (excludedIds.has(candidate.uuid)) return [];
    const sharedConcepts = sharedPatterns(patterns, mechanics(candidate).patterns);
    return sharedConcepts.length ? [{ card: candidate, sharedConcepts }] : [];
  }).sort((a, b) => a.sharedConcepts[0].priority - b.sharedConcepts[0].priority || a.card.name.localeCompare(b.card.name));
  // Preserve linked mechanics and template families before widening discovery.
  if (exact.length || core.length || concept.length) return { exact, core, concept };
  return discoveryCards(card, catalog, { exact, core, excludedIds });
}

export function discoveryCards(card: Card, catalog: Card[], templates = templateMatches(card, catalog)): SimilarEffectCards {
  if (!card.effect?.trim() && !card.effect_raw?.trim()) {
    return { exact: [], core: [], concept: [], attributes: attributeMatches(card, catalog) };
  }
  const { exact, core, excludedIds } = templates;
  const extract = explicitConcepts;
  const viewedConcepts = extract(card);
  const viewedIds = new Set(viewedConcepts.map((concept) => concept.id));
  const keywordPeers: SimilarConceptCard[] = [];
  const concept = viewedConcepts.length === 0 ? [] : catalog.flatMap((candidate): SimilarConceptCard[] => {
    if (excludedIds.has(candidate.uuid)) return [];
    const sharedConcepts = extract(candidate).filter((item) => viewedIds.has(item.id));
    const samePrimaryType = candidate.types.some((type) => card.types.includes(type));
    if (!sharedConcepts.length) return [];
    if (sharedConcepts.length === 1 && (viewedConcepts.length > 1 || !samePrimaryType)) {
      if (KEYWORD_CONCEPTS.some(({ id }) => id === sharedConcepts[0].id)) {
        keywordPeers.push({ card: candidate, sharedConcepts });
      }
      return [];
    }
    return [{ card: candidate, sharedConcepts }];
  });
  // A single named mechanic can rescue a sparse result, but should never
  // displace a multi-concept peer or a closer text match.
  let matches = concept;
  if (!exact.length && !core.length && !concept.length) {
    matches = keywordPeers.length ? keywordPeers : fallbackMatches(card, catalog);
  }
  const ranked = rankConcepts(card, matches);
  const focused = refineCrowdedList(card, ranked, catalog, excludedIds, ["distinctive", "related"]);
  const modified = refineModifiers(card, focused);
  const actions = refineActions(card, modified, "actions");
  if (actions.length <= 12) return { exact, core, concept: actions };
  const specific = refineCrowdedList(card, actions, catalog, excludedIds, ["specific"]);
  return { exact, core, concept: refineActions(card, specific, "protection-and-keywords") };
}

// Budget replacements intentionally retain the broader role-based search.
export function budgetRelatedCards(card: Card, catalog: Card[]): SimilarEffectCards {
  const { exact, core, excludedIds } = templateMatches(card, catalog);
  const viewedConcepts = effectConcepts(card);
  const viewedIds = new Set(viewedConcepts.map((concept) => concept.id));
  const concept = viewedConcepts.length === 0 ? [] : catalog.flatMap((candidate): SimilarConceptCard[] => {
    if (excludedIds.has(candidate.uuid)) return [];
    const sharedConcepts = effectConcepts(candidate).filter((item) => viewedIds.has(item.id));
    const samePrimaryType = candidate.types.some((type) => card.types.includes(type));
    if (sharedConcepts.length < 2 && !(viewedConcepts.length === 1 && sharedConcepts.length === 1 && samePrimaryType)) return [];
    return [{ card: candidate, sharedConcepts }];
  }).sort((a, b) => b.sharedConcepts.length - a.sharedConcepts.length || a.card.name.localeCompare(b.card.name));
  return { exact, core, concept };
}

/** Earliest print date across every edition – used to sort siblings oldest-to-newest. */
export function earliestReleaseDate(card: Card): string | null {
  if (card.editions.length === 0) return null;
  return [...card.editions].map((e) => e.set.release_date).sort()[0];
}

function numericCost(cost: CardCost): number | null {
  if (cost.type === "none" || cost.value === null) return null;
  const n = Number(cost.value);
  return Number.isFinite(n) ? n : null;
}

export interface StatDiff {
  cost: number | null;
  power: number | null;
  life: number | null;
  durability: number | null;
}

/**
 * `other`'s stat minus `card`'s, for each stat both cards have as a plain number – null where
 * either side isn't numeric (e.g. a symbolic "X" cost) rather than pretending 0. Deliberately just
 * the raw deltas, no aggregate "better/worse" verdict – same reasoning `similarCards`'s doc comment
 * gives for not ranking siblings at all.
 */
export function statDiff(card: Card, other: Card): StatDiff {
  const cardCost = numericCost(card.cost);
  const otherCost = numericCost(other.cost);
  return {
    cost: cardCost !== null && otherCost !== null ? otherCost - cardCost : null,
    power: card.power !== null && other.power !== null ? other.power - card.power : null,
    life: card.life !== null && other.life !== null ? other.life - card.life : null,
    durability: card.durability !== null && other.durability !== null ? other.durability - card.durability : null,
  };
}
