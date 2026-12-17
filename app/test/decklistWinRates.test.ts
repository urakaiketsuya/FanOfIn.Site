import type { Card } from "@gatcg/shared";
import { comparisonIdentity } from "../src/features/events/useDeckPerformance";
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DetailedDeckSection, VisualDeckSections } from '../src/features/events/DecklistSections';

const lines = [{ card: 'Recorded card', quantity: 2 }, { card: 'Unknown card', quantity: 1 }];
const cardsByName = new Map();
const priceByName = new Map();
const rates = new Map([['Recorded card', {
  loaded: true, impact: { score: 0 },
  estimate: { rate: 9.8 / 19, results: 9, games: { count: 9, rate: 5 / 9 },
    tournament: { adjustedWinRate: 0.48, deckCount: 200 } },
}], ['Unknown card', { loaded: true }]] as const);

for (const layout of ['list', 'rows', 'grid'] as const) {
  function render(performance?: typeof rates) {
    return renderToStaticMarkup(layout === 'list'
      ? createElement(DetailedDeckSection, { title: 'Main', lines, cardsByName, priceByName, showThumbnails: false, performance })
      : createElement(VisualDeckSections, {
        sections: [{ title: 'Main', lines }], cardsByName, priceByName,
        cardSize: layout === 'rows' ? 'rows' : 'medium', performance,
        priceTrendByName: new Map(), communityInclusionByName: undefined,
        fields: { cost: false, price: false, priceTrend: false, tags: false, simulator: false, community: false },
      }));
  }
  test(`${layout}: card rates preserve zero and distinguish missing evidence`, () => {
    const html = render(rates);
    assert.equal((html.match(/Card impact ·/g) ?? []).length, 2);
    assert.match(html, /Card impact · 0.0/);
    assert.match(html, /Estimated win rate · 51.6%/);
    assert.match(html, /<details[^>]*>.*Simulator games · 9 · 55.6%.*<\/details>/);
    assert.match(html, /Adjusted tournament win rate · 48.0%/);
    assert.doesNotMatch(html, /Clarent|GAO/);
    assert.match(html, /Card impact · —/);
    assert.match(html, /50% baseline/);
    assert.match(html, /Recorded card/);
    assert.match(html, /Unknown card/);
  });
  test(`${layout}: disabling card rates removes the field`, () => {
    assert.doesNotMatch(render(), /Estimated win rate|Card impact/);
  });
}

test("deck impact needs one known champion line and one canonical Spirit", () => {
  const catalog = ["Rai, One", "Rai, Two", "Lorraine", "Spirit of Water", "Miao, Spirit of Water"].map(name => ({
    name, types: ["CHAMPION"], subtypes: name.includes("Spirit") ? ["SPIRIT"] : [],
    elements: ["WATER"], effect: "Same text",
  } as Card));
  const identity = (...names: string[]) => comparisonIdentity(names.map(card => ({ card, quantity: 1 })), catalog);
  assert.deepEqual(identity("Rai, One", "Rai, Two", "Miao, Spirit of Water"), { champion: "Rai", spirit: "Spirit of Water" });
  assert.equal(identity("Rai, One", "Lorraine", "Spirit of Water"), null);
  assert.equal(identity("Rai, One"), null);
  assert.equal(identity("Rai, One", "Spirit of Water", "Unknown"), null);
});
