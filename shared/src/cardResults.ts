import type { Card } from './api-types.js';
import { REVIEWED_LINEAGES, reviewedChampionAccess, reviewedElementMinimumLevel } from './championAccess.js';
import { estimateDrawAndDamageInfluence } from './drawInfluence.js';
import type { AnalyticsDeck } from './fixtureResources.js';
import { createJinFuelPolicy } from './jinFuelReport.js';
import type { JinPlayWindow } from './jinFuelSequence.js';

export const CARD_RESULTS_TURNS = 5;
export const CARD_RESULTS_TARGET = 'Seething Intercession';
const SAMPLES = 512;
const blockers = ['hand', 'element', 'reserve'] as const;

/** The reviewed Jin policy observes legal activation windows without resolving the target. */
export function computeCardResults(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>, name: string) {
  if (name !== CARD_RESULTS_TARGET || !deck.main.some(line => line.name === name && line.quantity > 0)
    || !REVIEWED_LINEAGES.jin.every(champion => deck.material.some(line => line.name === champion && line.quantity > 0))) return null;
  const access = reviewedChampionAccess(deck.material, catalog, 'jin');
  const policy = createJinFuelPolicy(deck, catalog);
  const card = catalog.get(name);
  if (access?.spirit.name !== 'Spirit of Fire' || policy.status !== 'ready' || card?.cost_reserve == null || card.cost_reserve < 0) return null;
  const reserveCost = card.cost_reserve;
  const levelRequired = reviewedElementMinimumLevel(card.element, access.element, access.advanced);
  if (!Number.isFinite(levelRequired)) return null;

  const turns = Array.from({ length: CARD_RESULTS_TURNS }, () => ({
    drawn: 0, playable: 0, firstPlayable: 0, element: 0, levels: [0, 0, 0, 0],
    influence: [] as number[], bonus: 0, legalWindows: 0,
    blockers: { hand: 0, element: 0, reserve: 0 }, late: 0,
    guide: 0, floating: 0, discard: 0,
  }));
  let windows: JinPlayWindow[] = [];
  let firstPlayable = false, drawn = false;
  let example: JinPlayWindow | undefined;
  estimateDrawAndDamageInfluence(policy.main, [], 7, 'first', CARD_RESULTS_TURNS, SAMPLES,
    policy.progression, undefined, state => {
      const total = turns[state.turn - 1];
      drawn ||= windows.some(window => window.drawn);
      const legal = windows.find(window => window.inHand && window.level >= levelRequired && window.reserve >= reserveCost);
      if (!firstPlayable && legal) {
        firstPlayable = true;
        total.firstPlayable++;
        if (!example || (legal.guideLevels > 0 && legal.floatingMemoryPaid > 0 && !(example.guideLevels > 0 && example.floatingMemoryPaid > 0))) example = legal;
      }
      if (drawn) total.drawn++;
      if (firstPlayable) total.playable++;
      if (state.level >= levelRequired) total.element++;
      total.levels[state.level]++;
      const last = windows.at(-1);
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
        if (!windows.some(window => window.inHand)) total.blockers.hand++;
        else {
          if (!windows.some(window => window.inHand && window.level >= levelRequired)) total.blockers.element++;
          if (!windows.some(window => window.inHand && window.reserve >= reserveCost)) total.blockers.reserve++;
          // Costs and access must be satisfied at the same window.
          if (windows.some(window => window.inHand && window.level >= levelRequired)
            && windows.some(window => window.inHand && window.reserve >= reserveCost)) total.blockers.reserve++;
        }
      }
      windows = [];
      if (state.turn === CARD_RESULTS_TURNS) { firstPlayable = false; drawn = false; }
    }, {
      maximumLevel: policy.progression.lineage.length, messengerAttacks: true, checkpoint: () => {},
      observeTarget: { name, window: state => windows.push(state) },
    });

  return {
    reserveCost, levelRequired, element: card.element, samples: SAMPLES, example,
    points: turns.map((total, index) => {
      const influence = total.influence.sort((a, b) => a - b);
      const at = (p: number) => influence[Math.floor((influence.length - 1) * p)];
      return {
        turn: index + 1, drawn: total.drawn / SAMPLES, playable: total.playable / SAMPLES,
        firstPlayable: total.firstPlayable / SAMPLES, element: total.element / SAMPLES,
        levels: total.levels.map(count => count / SAMPLES),
        influence: influence.length ? { low: at(.1), median: at(.5), high: at(.9), bonus: total.bonus / total.legalWindows } : null,
        blockers: blockers.map(key => ({ key, chance: total.late ? total.blockers[key] / total.late : 0 })),
        guide: total.guide / SAMPLES, floating: total.floating / SAMPLES, discard: total.discard / SAMPLES,
      };
    }),
  };
}
