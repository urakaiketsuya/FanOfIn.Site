import {
  cardResourcesFromRules, DEFENSE_CARDS, fixedDrawSteps, normalizedCardRules, type Card,
} from '@gatcg/shared';

/** Printed source coverage per copy. Keep distinct destinations and named resources separate. */
export function swapRoles(card: Card): Set<string> {
  const rules = normalizedCardRules(card);
  const roles = new Set<string>();
  const defense = [
    /\b(?:intercept|taunt|redirect|recover|spellshield)\b/,
    /\bprevent\b[^.\n]*\bdamage\b/,
    /\bnegate target (?:attack|activation)\b/,
    /\breturn target (?:attacking )?ally(?: you don't control)? to its owner's (?:memory|hand)\b/,
  ];
  if (DEFENSE_CARDS.some(name => name === card.name) || defense.some(pattern => pattern.test(rules))) {
    roles.add('Defense');
  }

  // Ignore observed draws and draw instructions directed at an opponent.
  for (const clause of rules.split(/[.\n:]/)) {
    const own = clause
      .replace(/\b(?:when(?:ever)?|if) (?:you|an opponent) draws?[^,]*(?:,|$)/g, '')
      .replace(/\b(?:target (?:player|opponent)|(?:an |your |each )?opponents?) (?:may )?draws?[^,]*/g, '');
    for (const step of fixedDrawSteps(own)) {
      roles.add(step.destination === 'memory' ? 'Memory draw' : 'Hand draw');
    }
    if (/\bdraw (?:x|that many) cards?\b/.test(own)) {
      roles.add(/into (?:your )?memory/.test(own) ? 'Memory draw' : 'Hand draw');
    }
  }
  if (/\b(?:top|deck)\b[^\n]*\b(?:put|add)\b[^.\n]*\b(?:into|to) your hand\b/.test(rules) ||
      /\b(?:put|add)\b[^.\n]*\bfrom your deck (?:into|to) your hand\b/.test(rules)) roles.add('Hand access');

  if (/\b(?:active|floating) memory\b/.test(rules)) roles.add('Memory payment');
  if (/\breservable\b|\bpay for [^.\n]*reserve cost/.test(rules)) roles.add('Reserve payment');
  if (/\b(?:costs?|pay) [^.\n]{1,35} less (?:to|for)\b|\befficiency\b/.test(rules)) roles.add('Discount');
  for (const resource of cardResourcesFromRules(card, rules).produced) roles.add(resource);
  return roles;
}

export function coversSwapRoles(cut: ReadonlySet<string>, addition: ReadonlySet<string>): boolean {
  for (const role of cut) if (!addition.has(role)) return false;
  return true;
}
