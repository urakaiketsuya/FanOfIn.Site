import assert from "node:assert/strict";
import test from "node:test";
import type { Card, CardTagLookup } from "@gatcg/shared";
import { artworkSuggestions, relatedTags } from "../src/features/cards/artworkSuggestions";

const card = {
  name: "Lorraine, Spirit Knight",
  editions: [{ uuid: "first" }, { uuid: "other" }],
  subtypes: ["SWORD"],
} as Card;
const tags = ["Lorraine Allard", "Sword", "Castle", "Hat", "Shield", "Bird", "Mill", "Sky"].map(name => ({ name }));
const lookup: CardTagLookup = {
  cards: new Map(),
  editions: new Map([
    ["first", new Set(["Hat", "Mill"])],
    ["other", new Set(["Castle", "Mill"])],
    ["a", new Set(["Hat", "Sword", "Shield", "Mill"])],
    ["b", new Set(["Hat", "Shield", "Sky"])],
  ]),
};

test("art suggestions use explicit aliases, subtypes, sibling artwork and linked tags in order", () => {
  assert.deepEqual(artworkSuggestions(card, "first", lookup, tags, [], ["Bird"]), [
    { tag: "Lorraine Allard", source: "Card name" },
    { tag: "Sword", source: "Subtype" },
    { tag: "Castle", source: "Other printing" },
    { tag: "Shield", source: "Linked tag" },
  ]);
  assert.deepEqual(relatedTags(lookup, new Set(["Hat", "Sword"])), [["Shield", 2], ["Sky", 1]]);
});

test("removing evidence updates links, excludes edits and only offers published recent art tags", () => {
  const edits = [
    { id: "1", action: "remove" as const, tag: "Hat" },
    { id: "2", action: "add" as const, tag: "Lorraine" },
  ];
  assert.deepEqual(artworkSuggestions(card, "first", lookup, tags, edits, ["New", "Mill", "Hat", "bird", "Bird"]), [
    { tag: "Sword", source: "Subtype" },
    { tag: "Castle", source: "Other printing" },
    { tag: "Bird", source: "Recently used" },
  ]);
});

test("no partial character matches, invented labels or automatic selections", () => {
  const edits: [] = [];
  assert.deepEqual(artworkSuggestions({ ...card, name: "Lorraine's Rally", editions: [], subtypes: [] },
    "missing", lookup, tags, edits, []), []);
  assert.deepEqual(edits, []);
});
