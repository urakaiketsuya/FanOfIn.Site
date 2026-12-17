import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { databaseFixture } from "./helpers/database";
import { parseSaveInput } from "../src/deck-input";
import { deckSignatures } from "../src/deck-signatures";
import { getDeck, getPublicDeck, saveDeck, saveDeckSignatures, updateDeckDecklist, publishDeck } from "../src/decks";
import type { AuthUser } from "../src/auth";

const decklist = {
  main: [{ card: "First", quantity: 3 }, { card: "Drawn Blade", quantity: 3 }, { card: "Third", quantity: 1 }],
  material: [], sideboard: [{ card: "Side", quantity: 4 }],
};

test("migration 0044 gives an existing published deck automatic slots without changing its version", async () => {
  const { db, env } = databaseFixture("0043");
  try {
    db.exec("INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at) VALUES('a','a','a@test','A','now','now')");
    const user = { id: "a" } as AuthUser;
    const { id } = await saveDeck(env, user, parseSaveInput({ title: "Existing deck", format: "STANDARD", decklist,
      source: { provider: "manual", externalDeckId: "existing", label: "Manual" } }));
    const before = db.prepare("SELECT current_version_id, published_version_id, revision FROM user_decks WHERE id = ?").get(id);
    db.exec(readFileSync(new URL("../migrations/0044_deck_signature_cards.sql", import.meta.url), "utf8"));
    const deck = (await getDeck(env, user, id))!;
    assert.deepEqual(deck.signatureOverrides, [null, null]);
    assert.deepEqual(deck.decklist.main, decklist.main);
    assert.deepEqual(db.prepare("SELECT current_version_id, published_version_id, revision FROM user_decks WHERE id = ?").get(id), before);
    assert.deepEqual((await getPublicDeck(env, deck.publicSlug!))?.signatureCards, ["First", "Drawn Blade"]);
  } finally { db.close(); }
});

test("champion affinity breaks ties, unknown champions keep order, pins reserve either slot", () => {
  const rank = (champion: string, pins = "[null,null]") => deckSignatures(decklist, champion, pins, "STANDARD").cards;
  assert.deepEqual(rank("Lorraine"), ["Drawn Blade", "First"]);
  assert.deepEqual(rank("Unknown"), ["First", "Drawn Blade"]);
  assert.deepEqual(rank("Unknown", '[null,"First"]'), ["Drawn Blade", "First"]);
  assert.deepEqual(rank("Unknown", '["Third",null]'), ["Third", "First"]);
  assert.deepEqual(rank("Unknown", '["Removed",null]'), ["First", "Drawn Blade"]);
  assert.deepEqual(deckSignatures({ ...decklist, main: [] }, null, "[null,null]", "UNKNOWN").cards, []);
});

test("only owners can pin distinct main cards, reset defaults and change the published projection", async () => {
  const { db, env } = databaseFixture();
  try {
    db.exec("INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at) VALUES('a','a','a@test','A','now','now'),('b','b','b@test','B','now','now')");
    const user = { id: "a" } as AuthUser;
    const { id } = await saveDeck(env, user, parseSaveInput({ title: "Music", format: "STANDARD", decklist,
      source: { provider: "manual", externalDeckId: "music", label: "Manual" } }));
    const deck = (await getDeck(env, user, id))!;
    const slug = deck.publicSlug!;
    const write = { revision: deck.revision, overrides: ["Third", null] };
    await assert.rejects(saveDeckSignatures(env, { id: "b" } as AuthUser, id, write), /not found/);
    for (const overrides of [["Side", null], ["First", "First"], ["First"], ["Unknown", null], [false, null]]) {
      await assert.rejects(saveDeckSignatures(env, user, id, { ...write, overrides }), /distinct/);
    }
    db.exec("CREATE TRIGGER fail_pin BEFORE UPDATE OF signature_overrides_json ON user_decks BEGIN SELECT RAISE(ABORT, 'injected'); END");
    await assert.rejects(saveDeckSignatures(env, user, id, write), /injected/);
    assert.deepEqual(await getDeck(env, user, id), deck);
    db.exec("DROP TRIGGER fail_pin");
    const result = await saveDeckSignatures(env, user, id, write);
    assert.deepEqual((await getPublicDeck(env, slug))!.signatureCards, ["Third", "First"]);
    assert.deepEqual((await getDeck(env, user, id))!.signatureOverrides, write.overrides);
    await assert.rejects(saveDeckSignatures(env, user, id, write), /changed/);
    const reset = await saveDeckSignatures(env, user, id, { ...write, revision: result.revision, overrides: [null, null] });
    assert.deepEqual((await getPublicDeck(env, slug))!.signatureCards, ["First", "Drawn Blade"]);
    const again = await saveDeckSignatures(env, user, id, { ...write, revision: reset.revision });
    await updateDeckDecklist(env, user, id, { decklist: { ...decklist, main: decklist.main.slice(0, 1) }, format: "STANDARD",
      expectedRevision: again.revision, requestId: crypto.randomUUID() });
    assert.deepEqual((await getPublicDeck(env, slug))!.signatureCards, ["First"]);
    await publishDeck(env, user, id, { visibility: "private" });
    assert.equal(await getPublicDeck(env, slug), null);
  } finally { db.close(); }
});
