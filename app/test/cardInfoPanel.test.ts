import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { CardStat } from '@gatcg/shared';
import { CardTournamentResults } from '../src/features/cards/CardInfoPanel';

function render(loading = false, cardStat?: CardStat) {
  return renderToStaticMarkup(createElement(CardTournamentResults, { loading, cardStat, metaShare: cardStat ? 0 : null }));
}
test('loading stats never appear as missing data or zero results', () => {
  const html = render(true);
  assert.match(html, /Loading tournament stats/);
  assert.doesNotMatch(html, /No recorded tournament stats|Copy distribution unavailable|0%/);
});
test('no tournament observations have an explicit empty state', () => {
  assert.match(render(), /No recorded tournament stats/);
});
test('a recorded zero win rate remains a valid value', () => {
  const html = render(false, { adjustedWinRate: 0, deckCount: 1, eventCount: 1 } as CardStat);
  assert.match(html, /Adjusted win rate/);
  assert.match(html, />0\.0%/);
  assert.doesNotMatch(html, /No recorded tournament stats/);
});
test('tournament charts keep missing inclusion separate from a measured win rate', () => {
  const html = renderToStaticMarkup(createElement(CardTournamentResults, {
    cardStat: { adjustedWinRate: .493, deckCount: 200, eventCount: 15 } as CardStat,
    metaShare: null,
  }));
  assert.match(html, /width:49.3%/);
  assert.match(html, /Tournament inclusion.*—/);
  assert.doesNotMatch(html, /width:0%|NaN/);
});
