import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { decodeCatalog, encodeCatalog, packCatalog, unpackCatalog, type Catalog } from "../src/lib/sync/catalogPayload";

const source = readFileSync(new URL("../../data/card-catalog.json", import.meta.url));
const published: Catalog = JSON.parse(source.toString());

test("production catalog round-trips all fields and ordering with smaller JSON and gzip payloads", async () => {
  const packed = Buffer.from(encodeCatalog(published));
  assert.ok(packed.length < source.length);
  assert.ok(gzipSync(packed).length < gzipSync(source).length);
  assert.deepStrictEqual(await decodeCatalog(packed.toString()), published);
});

test("result order, repeated printings, omitted results and distinct metadata survive encoding", () => {
  const original = published.cards.find(card => card.editions.length >= 2)!;
  const [first, second] = original.editions;
  const different = { ...first, illustrator: "Another illustrator" };
  const card = { ...original, result_editions: [second, first, second, different] };
  const withoutResults = { ...original };
  delete withoutResults.result_editions;
  const sample = { generatedAt: published.generatedAt, cards: [card, withoutResults] };
  const payload = packCatalog(sample);
  assert.deepEqual(payload.cards[0].result_editions, [1, 0, 1, different]);
  assert.deepStrictEqual(unpackCatalog(JSON.parse(JSON.stringify(payload))), sample);
});

test("unknown payload versions and broken references fail before installation", () => {
  const sample = { generatedAt: published.generatedAt, cards: [published.cards.find(card => card.editions.length)!] };
  const payload = packCatalog(sample);
  assert.throws(() => unpackCatalog({ ...payload, version: 1 as 2 }), /Invalid catalog payload/);
  assert.throws(() => unpackCatalog({ ...payload, sets: [] }), /Invalid catalog reference/);
  payload.cards[0].result_editions = [-1];
  assert.throws(() => unpackCatalog(payload), /Invalid catalog reference/);
});

test("paged payloads reject missing or malformed pages before installation", async () => {
  const sample = { ...published, cards: published.cards.slice(0, 101) };
  const lines = encodeCatalog(sample).split("\n");
  assert.equal(lines.length, 4);
  await assert.rejects(decodeCatalog(lines.slice(0, -1).join("\n")), /Incomplete catalog/);
  await assert.rejects(decodeCatalog([lines[0], lines[1], "{"].join("\n")), SyntaxError);
  assert.deepStrictEqual(await decodeCatalog(lines.join("\n")), sample);
});
