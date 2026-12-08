import type { Card } from './api-types.js';
import { REVIEWED_LINEAGES, reviewedChampionAccess, reviewedElementMinimumLevel } from './championAccess.js';
import { estimateDrawAndDamageInfluence } from './drawInfluence.js';
import type { AnalyticsDeck } from './fixtureResources.js';
import { createJinFuelPolicy } from './jinFuelReport.js';
import { createCardResultsPolicy, isAdvancedResult } from './cardResultsPolicy.js';
import { createCardResultsReserve } from './cardResultsReserve.js';
import type { GuideEffect, JinPlayWindow } from './jinFuelSequence.js';

export const CARD_RESULTS_TURNS = 5;
export const CARD_RESULTS_TARGET = 'Seething Intercession';
const SAMPLES = 512;
const blockers = ['hand', 'element', 'reserve'] as const;

/** The reviewed Jin policy observes legal activation windows without resolving the target. */
export function computeCardResults(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>, name: string, heavenlyCondition = false) {
  const card = catalog.get(name);
  if (!card || !isAdvancedResult(card.element) || card.cost_reserve == null || !Number.isFinite(card.cost_reserve)
    || card.cost_reserve < 0 || !deck.main.some(line => line.name === name && line.quantity > 0)) return null;
  const reserveCost = card.cost_reserve;
  const access = name === CARD_RESULTS_TARGET && REVIEWED_LINEAGES.jin.every(champion => deck.material.some(line => line.name === champion && line.quantity > 0))
    ? reviewedChampionAccess(deck.material, catalog, 'jin') : null;
  const reviewed = access?.spirit.name === 'Spirit of Fire' ? createJinFuelPolicy(deck, catalog, true) : null;
  const policy = reviewed?.status === 'ready' && access
    ? { ...reviewed, opening: 7, champions: [access.spirit, ...access.lineage.map(entry => catalog.get(entry.name))], levelRequired: reviewedElementMinimumLevel(card.element, access.element, access.advanced), reviewed: true }
    : createCardResultsPolicy(deck, catalog, card);
  if (!policy) return null;
  const { levelRequired } = policy;
  const reserve = createCardResultsReserve(card, policy.champions);

  const turns = Array.from({ length: CARD_RESULTS_TURNS }, () => ({
    drawn: 0, playable: 0, firstPlayable: 0, element: 0, levels: Array.from({ length: policy.progression.lineage.length + 1 }, () => 0),
    openingInfluence: [] as number[], openingReserve: [] as number[], requiredReserve: [] as number[], affordable: 0,
    influence: [] as number[], bonus: 0, legalWindows: 0,
    blockers: { hand: 0, element: 0, reserve: 0 }, late: 0,
    guideEffects: {} as Partial<Record<GuideEffect, number>>,
    guide: 0, floating: 0, discard: 0,
  }));
  let windows: JinPlayWindow[] = [];
  let firstPlayable = false, drawn = false;
  let example: (JinPlayWindow & { requiredReserve: number }) | undefined;
  estimateDrawAndDamageInfluence(policy.main, [], policy.opening, 'first', CARD_RESULTS_TURNS, SAMPLES,
    policy.progression, undefined, state => {
      const total = turns[state.turn - 1];
      drawn ||= windows.some(window => window.drawn);
      const evaluated = windows.map(window => {
        const requirement = reserve.at(window, window.level >= levelRequired);
        return { ...window, elementEligible: requirement.eligible, requiredReserve: requirement.cost, affordable: window.reserve >= requirement.cost };
      });
      const legal = evaluated.find(window => window.inHand && window.elementEligible && window.affordable);
      if (!firstPlayable && legal) {
        firstPlayable = true;
        total.firstPlayable++;
        if (!example || (legal.guideLevels > 0 && legal.floatingMemoryPaid > 0 && !(example.guideLevels > 0 && example.floatingMemoryPaid > 0))) example = legal;
      }
      if (drawn) total.drawn++;
      if (firstPlayable) total.playable++;
      if (state.level >= levelRequired) total.element++;
      total.levels[state.level]++;
      const opening = evaluated[0];
      if (opening) {
        total.openingInfluence.push(opening.influence);
        total.openingReserve.push(opening.reserve);
        total.requiredReserve.push(opening.requiredReserve);
        if (opening.affordable) total.affordable++;
      }
      const last = windows.at(-1);
      for (const key of Object.keys(last?.guideEffects ?? {}) as GuideEffect[]) {
        total.guideEffects[key] = (total.guideEffects[key] ?? 0) + 1;
      }
      if (last?.guideLevels) total.guide++;
      if (last?.floatingMemoryPaid) total.floating++;
      if (last?.discarded) total.discard++;
      if (legal) {
        total.influence.push(legal.influence);
        total.legalWindows++;
        if (legal.influence - 1 <= 4) total.bonus++;
      }
      if (drawn && !firstPlayable) {
        total.late++;
        const held = evaluated.filter(window => window.inHand);
        if (!held.length) total.blockers.hand++;
        else if (!held.some(window => window.elementEligible)) total.blockers.element++;
        else total.blockers.reserve++;
      }
      windows = [];
      if (state.turn === CARD_RESULTS_TURNS) { firstPlayable = false; drawn = false; }
    }, {
      heavenlyCondition,
      setupMemoryCosts: policy.progression.lineage.map(card => card.memory),
      maximumLevel: policy.progression.lineage.length, messengerAttacks: true, checkpoint: () => {},
      observeTarget: { name, window: state => windows.push(state) },
    });

  return {
    reviewed: 'reviewed' in policy, opening: policy.opening,
    reserveCost, reserveAdjusted: reserve.adjusted, elementBypass: reserve.hasBypass, levelRequired, element: card.element, samples: SAMPLES, example,
    points: turns.map((total, index) => {
      const range = (values: number[]) => {
        const sorted = values.sort((a, b) => a - b);
        const at = (p: number) => sorted[Math.floor((sorted.length - 1) * p)];
        return sorted.length ? { low: at(.1), median: at(.5), high: at(.9) } : null;
      };
      const influence = range(total.influence);
      return {
        turn: index + 1, drawn: total.drawn / SAMPLES, playable: total.playable / SAMPLES,
        firstPlayable: total.firstPlayable / SAMPLES, element: total.element / SAMPLES,
        levels: total.levels.map(count => count / SAMPLES),
        influence: influence ? { ...influence, bonus: total.bonus / total.legalWindows } : null,
        resources: { influence: range(total.openingInfluence), reserve: range(total.openingReserve), required: range(total.requiredReserve),
          affordable: total.openingReserve.length ? total.affordable / total.openingReserve.length : null },
        blockers: blockers.map(key => ({ key, chance: total.late ? total.blockers[key] / total.late : 0 })),
        guideEffects: Object.entries(total.guideEffects).map(([name, count]) => ({ name, chance: count / SAMPLES })),
        guide: total.guide / SAMPLES, floating: total.floating / SAMPLES, discard: total.discard / SAMPLES,
      };
    }),
  };
}
