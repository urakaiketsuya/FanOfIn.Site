import assert from "node:assert/strict";
import { test } from "node:test";
import { deckShareUrl } from "../src/lib/deckShareUrl";

test("copied public deck links use the canonical list route on the main site", () => {
  assert.equal(
    deckShareUrl("93e27527b4904936842fe1f95856fce1"),
    "https://fanofin.site/decks/93e27527b4904936842fe1f95856fce1",
  );
});
