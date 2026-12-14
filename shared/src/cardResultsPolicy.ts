import type { Card } from './api-types.js';
import { fixedDrawSteps, supportedDrawEffect, type InfluenceDrawSource } from './drawInfluence.js';
import { aggregateLines, type AnalyticsDeck } from './fixtureResources.js';
import { JIN_FUEL_ROLES, cardResultsGuideSetup } from './jinFuelReport.js';

// These Fractals can be played at printed reserve with no required target or
// additional activation cost. The policy declines their optional abilities.
const reviewedFractals = new Set([
  'Bifurcating Fractal', 'Fractal of Insight', 'Fractal of Intrusion', 'Fractal of Mana',
  'Fractal of Polar Depths', 'Fractal of Refreshment', 'Fractal of Snow', 'Fractal of Sparks',
  'Fractal of Waves', 'Indissoluble Fractal', 'Protective Fractal', 'Unstable Fractal',
]);
const basic = new Set(['NORM', 'FIRE', 'WATER', 'WIND']);
export const isAdvancedResult = (element: string) => !!element && !basic.has(element);
const family = (card: Card) => card.name.split(',')[0].toLowerCase();
const memory = (card: Card) => card.cost_memory != null && Number.isInteger(card.cost_memory) && card.cost_memory >= 0;
const printedLineage = (card: Card) => card.effect?.match(/\*\*([\w'’ -]+) Lineage\*\*/i)?.[1].toLowerCase();

export function createCardResultsPolicy(deck: AnalyticsDeck, catalog: ReadonlyMap<string, Card>, target: Card) {
  const champions = aggregateLines(deck.material).flatMap(line => {
    const card = catalog.get(line.name);
    return card?.types.includes('CHAMPION') ? [card] : [];
  });
  const spirits = champions.filter(card => card.level === 0);
  if (spirits.length !== 1) return null;
  const [spirit] = spirits;
  const starts = fixedDrawSteps(spirit.effect?.split('\n')[0] ?? '');
  if (starts.length !== 1 || starts[0].destination !== 'hand' || !starts[0].count) return null;

  // Enumerate printed progression routes. For a branching deck, prefer a route
  // enabling the selected element, then favor lower printed materialization costs.
  const accessLevel = (element: string, lineage: Card[]) => {
    if (element === 'NORM' || spirit.element === element) return 0;
    const index = lineage.findIndex(card => card.element === element || (element === 'EXALTED' && isAdvancedResult(card.element)));
    return index < 0 ? Infinity : index + 1;
  };
  let paths: Card[][] = [[]];
  for (let level = 1; level <= 4; level++) {
    paths = paths.flatMap(path => {
      if (path.length !== level - 1) return [path];
      const candidates = champions.filter(card => card.level === level && memory(card)
        && (!printedLineage(card) || (level > 1 && printedLineage(card) === family(path[level - 2]))));
      return candidates.length ? candidates.map(card => [...path, card]) : [path];
    });
  }
  const cost = (path: Card[]) => path.reduce((sum, card) => sum + card.cost_memory!, 0);
  paths.sort((a, b) => (accessLevel(target.element, a) - accessLevel(target.element, b)) || b.length - a.length || cost(a) - cost(b));
  const lineage = paths[0];
  const useLacunarity = deck.main.some(line => line.name === 'Lacunarity Guide' && line.quantity > 0)
    && Number.isFinite(accessLevel('WATER', lineage));
  const main: InfluenceDrawSource[] = aggregateLines(deck.main).sort((a, b) => a.name.localeCompare(b.name)).map(line => {
    const card = catalog.get(line.name);
    if (!card) return { ...line, reserve: null, draws: 0, discard: 0 };
    const effect = card.effect ?? '';
    const draw = supportedDrawEffect(card);
    const fractal = useLacunarity && reviewedFractals.has(card.name)
      && card.types.includes('PHANTASIA') && card.subtypes.includes('FRACTAL');
    const role = useLacunarity && card.name === 'Lacunarity Guide' ? 'lacunarity'
      : fractal ? 'fractal' : card.name === 'Seething Intercession' ? 'seething'
      : card.name === 'Avatar of Harmonia' ? 'harmonia' : JIN_FUEL_ROLES[card.name as keyof typeof JIN_FUEL_ROLES];
    // Play simple Allies to establish memory. Complex Allies remain payment fodder.
    const simpleAlly = card.types.includes('ALLY') && !card.types.includes('UNIQUE') && !card.types.includes('TOKEN') && (card.cost_reserve ?? 0) > 0
      && (!effect.trim() || /^(?:\*\*(?:Vigor|Taunt|Intercept|Stealth|Spellshroud|True Sight|Ranged \d+)\*\*[, .\s]*)+$/i.test(effect.trim()));
    const reserve = card.cost_reserve;
    const floatingLine = effect.split('\n').map(line => line.trim()).find(line =>
      /^(?:\[(?:Class Bonus|Level \d+\+)\]\s*)*\*\*Floating Memory\*\*/i.test(line));
    const floatingLevel = Number(floatingLine?.match(/\[Level (\d+)\+\]/i)?.[1] ?? 0);
    const floatingMemoryLevels = floatingLine ? [spirit, ...lineage].flatMap((champion, level) =>
      level >= floatingLevel && (!/\[Class Bonus\]/i.test(floatingLine) || champion.classes.some(value => card.classes.includes(value))) ? [level] : []) : undefined;
    return {
      ...line, reserve, draws: role === 'loot' ? 2 : draw?.steps.reduce((n, step) => n + step.count, 0) ?? 0,
      drawSteps: role === 'loot' ? undefined : draw?.steps,
      discard: role === 'loot' ? 1 : draw?.discard ?? 0,
      jinFuelRole: role ?? (draw ? 'setup' : simpleAlly ? 'reserve-setup' : undefined),
      entersRested: fractal && /\*\*Hindered\*\*/i.test(effect),
      resolvesTo: card.types.includes('ACTION') ? 'graveyard' : 'field',
      subtypes: card.subtypes, fireElement: card.element === 'FIRE', floatingMemoryLevels,
      minimumLevel: accessLevel(card.element, lineage), ...cardResultsGuideSetup(card.name), damage: role === 'ignite' ? 'ignite-fate' : undefined,
    };
  });
  return {
    opening: starts[0].count, champions: [spirit, ...lineage],
    levelRequired: accessLevel(target.element, lineage),
    progression: { rai: false, spiritLife: spirit.life ?? undefined, lineage: lineage.map(card => ({ name: card.name, memory: card.cost_memory!, life: card.life ?? undefined })) },
    main,
  };
}
