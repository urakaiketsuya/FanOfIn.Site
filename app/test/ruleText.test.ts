import assert from "node:assert/strict";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import RuleText from "../src/features/learn-to-play/RuleText";

function links(children: string) {
  const html = renderToStaticMarkup(jsx(RuleText, { children }));
  assert.equal(html.replace(/<[^>]+>/g, ""), children);
  const anchors = [...html.matchAll(/<a href="https:\/\/rules.gatcg.com\/glossary\/([^"]+)" target="_blank" rel="noopener noreferrer"/g)];
  return anchors.map(match => match[1]);
}

test("whole phrases open official definitions in a separate browsing context", () => {
  assert.deepEqual(links("Casella sings. On Premiere, add a buff counter. On Enter or Empower 2?"), [
    "keywords-and-abilities#casella-sings", "keywords-and-abilities#on-premiere",
    "game-terms#buff-counters", "keywords-and-abilities#on-enter", "keywords-and-abilities#empower-n",
  ]);
});

test("zone names and partial matches stay plain", () => {
  assert.deepEqual(links("Passing cards into memory. Memory 3+ and Floating Memory."), [
    "keywords-and-abilities#memory-n", "keywords-and-abilities#floating-memory",
  ]);
});
