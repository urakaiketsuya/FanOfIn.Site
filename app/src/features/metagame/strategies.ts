import { decodeCardLines, type Card, type DeckCardIndexData } from '@gatcg/shared';

type Rules = Pick<Card, 'name' | 'types' | 'cost_reserve' | 'power' | 'effect_raw'>;

const strategies = [
  { name: 'Aggro', signal: 'Low-cost attackers', minimum: 0.20 },
  { name: 'Control', signal: 'Negation and removal', minimum: 0.15 },
  { name: 'Resource denial', signal: 'Discard, memory disruption and taxes', minimum: 0.10 },
] as const;

function signals(card: Rules) {
  const text = (card.effect_raw ?? '').toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ');
  const power = card.power ?? 0;
  const pressure = card.types.some(type => type === 'ATTACK' || type === 'ALLY')
    && power >= 2 && (card.cost_reserve ?? Infinity) <= Math.min(power, 3);
  const control = /negate target [^.]{0,55}activation|(?:destroy|banish|return) target (?:\w+ ){0,2}ally\b(?! you control)|destroy all allies/.test(text);
  const denial = /opponents? activate[^.]{0,25} costs? \(?\d+\)? more|opponent discards? |opponent's (?:hand and )?memory[^.]{0,40}discard |banish [^.]{0,45}from target opponent's memory/.test(text);
  return [pressure, control, denial];
}

export function strategyReport(field: Pick<DeckCardIndexData, 'decks' | 'cardNames'>, cards: Rules[]) {
  const catalog = new Map(cards.map(card => [card.name, signals(card)]));
  const rows = strategies.map(strategy => ({ ...strategy, count: 0, evidence: new Map<string, number>() }));
  let analyzed = 0;
  for (const deck of field.decks) {
    const main = decodeCardLines(deck.main, field.cardNames);
    if (!main.length || main.some(line => !catalog.has(line.name))) continue;
    analyzed++;
    const totals = rows.map(() => 0);
    const names = rows.map(() => new Set<string>());
    let size = 0;
    for (const { name, quantity } of main) {
      size += quantity;
      catalog.get(name)!.forEach((matches, i) => {
        if (matches) {
          totals[i] += quantity;
          names[i].add(name);
        }
      });
    }
    rows.forEach((row, i) => {
      if (names[i].size < 2 || totals[i] / size < row.minimum) return;
      row.count++;
      for (const name of names[i]) row.evidence.set(name, (row.evidence.get(name) ?? 0) + 1);
    });
  }
  return {
    analyzed,
    rows: rows.map(({ name, signal, count, evidence }) => ({
      name, signal, count, share: analyzed ? 100 * count / analyzed : 0,
      example: [...evidence].sort(([a,x], [b,y]) => y - x || a.localeCompare(b))[0]?.[0],
    })),
  };
}
