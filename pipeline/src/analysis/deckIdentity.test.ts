import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { buildCardIndex } from "../cards/catalog.js";
import { buildDeckSignature } from "./decklists.js";

test("tournament identity excludes Spirits and sideboards and keeps weighted elements", () => {
  const { cards } = JSON.parse(readFileSync(new URL("../../../data/card-catalog.json", import.meta.url), "utf8"));
  const signature = buildDeckSignature(1, {
    main: [{ card: "Arcane Blast", quantity: 3 }],
    material: ["Spirit of Water", "Rai, Archmage", "Rai, Mana Weaver"].map(card => ({ card, quantity: 1 })),
    sideboard: [{ card: "Lorraine, Blademaster", quantity: 3 }],
  }, buildCardIndex(cards));
  assert.equal(signature.championName, "Rai");
  assert.deepEqual(signature.elements, ["ARCANE", "WATER"]);
  assert.deepEqual(signature.unmatchedCardNames, []);
});
