import type { Card } from './api-types.js';

type ReserveState = { level: number; damageCounters: number };
type Champion = Pick<Card, 'name' | 'classes'>;

/** Recognize standalone printed clauses whose inputs exist in the sequence model. */
export function createCardResultsReserve(card: Card, champions: (Champion | undefined)[]) {
  const printed = card.cost_reserve ?? 0;
  const discounts: ((state: ReserveState) => number)[] = [];
  const bypasses: ((state: ReserveState) => number | null)[] = [];
  for (const line of (card.effect ?? '').split('\n')) {
    const text = line.trim();
    const prefix = text.match(/^(?:\[[^\]]+\]\s*)*/)?.[0] ?? '';
    const clause = text.slice(prefix.length);
    const checks: ((state: ReserveState) => boolean)[] = [];
    let supported = true;
    for (const [, tag] of prefix.matchAll(/\[([^\]]+)\]/g)) {
      const threshold = tag.match(/^(Level|Damage) (\d+)\+$/i);
      if (threshold) {
        const limit = Number(threshold[2]);
        if (threshold[1].toLowerCase() === 'level') checks.push(state => state.level >= limit);
        else checks.push(state => state.damageCounters >= limit);
      } else if (tag.toLowerCase() === 'class bonus') {
        checks.push(state => champions[state.level]?.classes.some(value => card.classes.includes(value)) ?? false);
      } else if (/^[\w'’ -]+ Bonus$/i.test(tag)) {
        const name = tag.slice(0, -6).trim().toLowerCase();
        checks.push(state => {
          const champion = champions[state.level]?.name.toLowerCase();
          return !!champion && (champion === name || champion.startsWith(`${name},`));
        });
      } else {
        supported = false;
      }
    }
    if (!supported) continue;
    const applies = (state: ReserveState) => checks.every(check => check(state));
    const fixed = clause.match(/^This card costs (\d+) less to activate(?:\.|$)/i);
    const perDamage = clause.match(/^This card costs (\d+) less to activate for every (\w+) damage counters on your champion\./i);
    const damageSteps: Record<string, number> = { four: 4, eight: 8 };
    const divisor = perDamage && (damageSteps[perDamage[2].toLowerCase()] ?? Number(perDamage[2]));
    const bypass = clause.match(/^You may ignore this card['’]s elemental requirements as you activate it\. If you do, it costs (\d+) more to activate\./i);
    if (fixed) discounts.push(state => applies(state) ? Number(fixed[1]) : 0);
    else if (/^\*\*Efficiency\*\*(?:\s|$)/i.test(clause)) discounts.push(state => applies(state) ? state.level : 0);
    else if (perDamage && divisor && divisor > 0) discounts.push(state => applies(state) ? Number(perDamage[1]) * Math.floor(state.damageCounters / divisor) : 0);
    else if (bypass) bypasses.push(state => applies(state) ? Number(bypass[1]) : null);
  }

  return {
    adjusted: discounts.length > 0 || bypasses.length > 0,
    hasBypass: bypasses.length > 0,
    at(state: ReserveState, elementEnabled: boolean) {
      const base = printed - discounts.reduce((sum, discount) => sum + discount(state), 0);
      if (elementEnabled) return { cost: Math.max(0, base), eligible: true };
      const extras = bypasses.flatMap(bypass => bypass(state) ?? []);
      return extras.length ? { cost: Math.max(0, base + Math.min(...extras)), eligible: true }
        : { cost: Math.max(0, base), eligible: false };
    },
  };
}
