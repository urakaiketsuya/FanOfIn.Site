const mean = xs => xs.length ? xs.reduce((a,b) => a+b, 0) / xs.length : null;

export function compareSwaps(seed, swaps, alternatives, candidates) {
  const [top, ...lower] = swaps;
  const distinct = alternatives.filter(s => !swaps.some(t => t.cut === s.cut && t.add === s.add));
  const follows = (row, swap) => (row.main.get(swap.cut) ?? 0) < seed.main.get(swap.cut) &&
    (row.main.get(swap.add) ?? 0) > (seed.main.get(swap.add) ?? 0);
  // Candidates arrive nearest first. Keep one mutually exclusive observation per arm per event.
  function compare(choices) {
    const leaders = new Map(), others = new Map();
    for (const row of candidates) {
      const leader = follows(row, top);
      const other = choices.find(s => follows(row, s));
      if (leader === Boolean(other)) continue;
      const arm = leader ? leaders : others;
      if (!arm.has(row.eventId)) arm.set(row.eventId, { row, swap: other });
    }
    const pairs = [];
    for (const [event, { row }] of leaders) {
      const opponent = others.get(event);
      if (!opponent || row.player === opponent.row.player) continue;
      pairs.push({ event, leader: row.deckId, other: opponent.row.deckId,
        choice: choices.indexOf(opponent.swap), difference: row.winRate - opponent.row.winRate });
    }
    return { choices: choices.map(({cut, add}) => ({cut, add})), pairs };
  }
  return { seed: seed.deckId, champion: seed.championName, lower: compare(lower), alternatives: compare(distinct) };
}

export function summarizeComparisons(comparisons) {
  function summarize(key) {
    const eligible = comparisons.filter(c => c[key].choices.length);
    const rows = eligible.filter(c => c[key].pairs.length);
    const gaps = rows.map(c => mean(c[key].pairs.map(p => p.difference)));
    const pairs = rows.flatMap(c => c[key].pairs);
    return { eligible: eligible.length, supported: rows.length, pairs: pairs.length,
      events: new Set(pairs.map(p => p.event)).size,
      wins: gaps.filter(g => g > 1e-9).length, losses: gaps.filter(g => g < -1e-9).length,
      meanGap: mean(gaps) };
  }
  return { lower: summarize('lower'), alternatives: summarize('alternatives') };
}
