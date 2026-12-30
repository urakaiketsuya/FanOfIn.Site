import assert from "node:assert/strict";
import test from "node:test";
import type { Card, CardTagLookup } from "@gatcg/shared";
import { advanceQueue, emptyQueueProgress, queuePosition, untaggedArtwork } from "../src/features/cards/artworkQueue";
import { decodeBrowseState, encodeBrowseState } from "../src/lib/browseState";

const cards = [
  { uuid: "z", name: "Zulu", editions: [{ uuid: "other", image: "z.jpg" }] },
  { uuid: "a", name: "Alpha", editions: [
    { uuid: "tagged", image: "a.jpg" }, { uuid: "gameplay", image: "b.jpg" }, { uuid: "missing" },
  ] },
  { uuid: "preview:x", name: "Preview", editions: [{ uuid: "x", image: "x.jpg" }] },
] as Card[];
const lookup: CardTagLookup = { cards: new Map(), editions: new Map([
  ["tagged", new Set(["Castle"])], ["gameplay", new Set(["Mill"])],
]) };
const items = untaggedArtwork(cards, lookup);

test("queue checks each printing independently, ignores gameplay and needs published artwork", () => {
  assert.deepEqual(items.map(i => i.edition.uuid), ["gameplay", "other"]);
  assert.deepEqual(cards.map(c => c.uuid), ["z", "a", "preview:x"]);
});

test("skipping, submitting, resuming and revisiting never repeat submitted artwork", () => {
  const start = emptyQueueProgress();
  const skipped = advanceQueue(start, "gameplay", "skipped");
  assert.equal(start.skipped.size, 0);
  assert.deepEqual(queuePosition(items, skipped), { current: items[1], remaining: 1, skipped: 1 });
  const submitted = advanceQueue(skipped, "other", "submitted");
  const resumed = decodeBrowseState<typeof submitted>(encodeBrowseState(submitted));
  assert.deepEqual(queuePosition(items, resumed), { current: undefined, remaining: 0, skipped: 1 });
  const revisit = { ...resumed, skipped: new Set<string>() };
  assert.equal(queuePosition(items, revisit).current, items[0]);
  assert.equal(queuePosition(items, advanceQueue(revisit, "gameplay", "submitted")).remaining, 0);
});

test("resume follows the printing through catalog changes and drops newly tagged items", () => {
  const progress = { ...emptyQueueProgress(), current: "other" };
  assert.equal(queuePosition(items, progress).current, items[1]);
  assert.equal(queuePosition(items.slice(0, 1), progress).current, items[0]);
  assert.deepEqual(queuePosition([], progress), { current: undefined, remaining: 0, skipped: 0 });
});
