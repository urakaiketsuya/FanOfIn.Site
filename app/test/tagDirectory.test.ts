import assert from "node:assert/strict";
import test from "node:test";
import { buildCardTagLookup, directoryAliases, directoryTags, resolveTag, type Card, type CardTagsData, type TagDirectory } from "@gatcg/shared";
import { artTagImages, linkedArtTags } from "../src/features/cards/artTagLinks";
import { artworkSuggestions } from "../src/features/cards/artworkSuggestions";
import { editionWithTag, emptyFilterState } from "../src/features/cards/filters";

const directory: TagDirectory = {
  revision: 2,
  aliases: [{ name: "Stronghold", target: "Fortress" }, { name: "Fortress", target: "Castle" }],
  links: [{ tag: "Sword", other: "Castle", hidden: true }, { tag: "Dragon", other: "Castle", hidden: false }],
  portraits: [{ tag: "Castle", edition: "b" }],
};
const aliases = directoryAliases(directory);
const card = { uuid: "c", name: "Castle", subtypes: [], editions: [{ uuid: "a", image: "a.jpg", set: { prefix: "DOA" }, rarity: 1 }, { uuid: "b", image: "b.jpg", set: { prefix: "DOA" }, rarity: 1 }] } as Card;
const raw = {
  tags: ["Castle", "Fortress", "Sword", "Dragon"].map(name => ({ name, cardCount: 1, status: "approved" })),
  cards: { c: [0, 1, 2] }, editions: { a: [0, 1, 2], b: [1, 2] },
} as CardTagsData;

test("merges preserve printing membership and count each card once across alias chains", () => {
  const data = directoryTags(raw, [], [card], aliases);
  assert.equal(resolveTag(" stronghold ", aliases), "Castle");
  assert.deepEqual(data.tags.map(t => [t.name, t.cardCount]), [["Castle", 1], ["Sword", 1], ["Dragon", 0]]);
  const corrected = directoryTags(raw, [{ cardUuid: "c", editionUuid: "a", tag: "Castle", action: "remove" }], [card], aliases);
  const lookup = { ...buildCardTagLookup(corrected), aliases, directory };
  assert.equal(editionWithTag(card, { ...emptyFilterState(), tags: new Set(["Fortress"]) }, lookup)?.uuid, "b");
  assert.deepEqual(raw.editions.a, [0, 1, 2]);
});

test("portraits require matching artwork and curated relationships work in either direction", () => {
  const data = directoryTags(raw, [], [card], aliases);
  const lookup = { ...buildCardTagLookup(data), aliases, directory };
  assert.equal(artTagImages([card], lookup).get("Castle"), "b.jpg");
  assert.equal(artTagImages([{ ...card, editions: card.editions.slice(0, 1) }], lookup).get("Castle"), "a.jpg");
  assert.deepEqual(linkedArtTags("Castle", card.editions.map(edition => ({ edition })), lookup), [["Dragon", 0]]);
  assert.deepEqual(linkedArtTags("Dragon", [], lookup), [["Castle", 0]]);
  assert.deepEqual(artworkSuggestions({ ...card, name: "Other", editions: [] }, "new", lookup, data.tags,
    [{ id: "1", tag: "Castle", action: "add" }], []), [{ tag: "Dragon", source: "Linked tag" }]);
});
