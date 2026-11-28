import assert from "node:assert/strict";
import { test } from "node:test";
import type { Card, OmnidexDecklist } from "@gatcg/shared";
import { buildDecklistText, buildRarityDecklistText } from "../src/lib/decklistText";

const catalog = new Map([
  ["Card Name", { editions: [{ uuid: "sr", rarity: 4 }, { uuid: "csr", rarity: 7 }, { uuid: "reprint", rarity: 4 }] } as Card],
]);
const deck: OmnidexDecklist = {
  main: [{ card: "Card Name", quantity: 4, printings: [{ editionUuid: "sr", quantity: 1 }, { editionUuid: "csr", quantity: 2 }] }],
  material: [{ card: "Unknown", quantity: 1 }],
  sideboard: [],
  song: [{ card: "Card Name", quantity: 1, printings: [{ editionUuid: "unavailable", quantity: 1 }] }],
};
const extra = [{ title: "Tokens", lines: [{ card: "Token", quantity: 2 }] }];

test("rarity copy preserves sections and quantities across known, open and unavailable printings", () => {
  assert.equal(buildRarityDecklistText(deck, catalog, extra), [
    "# Tokens\n2 Token",
    "# Main\n1 Card Name (SR)\n2 Card Name (CSR)\n1 Card Name (SR / CSR)",
    "# Material\n1 Unknown",
    "# Song\n1 Card Name",
  ].join("\n\n"));
});

test("standard and printing copies retain their existing text formats", () => {
  const standard = "# Tokens\n2 Token\n\n# Main\n4 Card Name\n\n# Material\n1 Unknown\n\n# Song\n1 Card Name";
  assert.equal(buildDecklistText(deck, extra), standard);
  assert.equal(buildDecklistText(deck, extra, true), standard
    .replace("4 Card Name", "4 Card Name [printings:sr=1,csr=2]")
    .replace("1 Card Name", "1 Card Name [printings:unavailable=1]"));
});
