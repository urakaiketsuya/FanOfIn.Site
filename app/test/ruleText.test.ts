import assert from "node:assert/strict";
import test from "node:test";
import { jsx } from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import RuleText from "../src/features/learn-to-play/RuleText";

function triggers(children: string) {
  const html = renderToStaticMarkup(jsx(RuleText, { children }));
  assert.equal(html.replace(/<[^>]+>/g, ""), children);
  assert.doesNotMatch(html, /<a |target=/);
  return [...html.matchAll(/aria-haspopup="dialog" aria-label="([^"]+) definition"/g)].map(match => match[1]);
}

test("whole phrases have in-page definition buttons", () => {
  assert.deepEqual(triggers("Casella sings. On Premiere, add a buff counter. On Enter or Empower 2?"), [
    "Casella sings", "On Premiere", "buff counter", "On Enter", "Empower",
  ]);
});

test("zone names and partial matches stay plain", () => {
  assert.deepEqual(triggers("Passing cards into memory. Memory 3+ and Floating Memory."), [
    "Memory", "Floating Memory",
  ]);
});
