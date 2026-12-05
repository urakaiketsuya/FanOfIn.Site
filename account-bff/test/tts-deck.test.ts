import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import type { Card, PublicDeck } from "../../shared/src/index.ts";
import { buildTtsDeck, resolveCard } from "../lib/tts-deck.ts";

const slug = "a".repeat(32);
const catalog = [
  { name: "Alpha", uuid: "card-a", editions: [{ uuid: "ed-a1", image: "/cards/images/ed-a1.jpg" }, { uuid: "ed-a2", image: "/cards/images/ed-a2.jpg" }] },
  { name: "Alphabet", uuid: "card-x", editions: [{ uuid: "ed-x", image: "/cards/images/ed-x.jpg" }] },
  { name: "Flip", uuid: "card-f", editions: [{ uuid: "ed-f", image: "/cards/images/ed-f.jpg", is_default: true, other_orientations: [{ edition: { image: "/cards/images/ed-fb.jpg" } }] }] },
  { name: "Evil", uuid: "card-e", editions: [{ uuid: "ed-e", image: "https://evil.example/x.jpg" }] },
] as unknown as Card[];
const deck = {
  publicSlug: slug, visibility: "public", title: "Test", description: "", owner: { displayName: "Avery", profileSlug: "b".repeat(24) },
  championName: null, format: "STANDARD", versionNumber: 1, publishedAt: "2026-11-22T00:00:00Z",
  decklist: {
    main: [{ card: "Alpha", quantity: 3, printings: [{ editionUuid: "ed-a2", quantity: 1 }] }, { card: "Missing", quantity: 2 }, { card: "Evil", quantity: 1 }, { card: "Flip", quantity: 1 }],
    material: [], sideboard: [{ card: "Alpha", quantity: 0 }],
  },
} as unknown as PublicDeck;

test("resolveCard accepts exact names only and rejects non-catalog image paths", () => {
  assert.equal(resolveCard("alpha", catalog)?.cardId, "card-a");
  assert.equal(resolveCard("Alph", catalog), undefined);
  assert.equal(resolveCard("Evil", catalog), undefined);
});

test("buildTtsDeck keeps chosen printings, falls back safely and skips empty lines", async () => {
  const urls: string[] = [];
  const fetcher = async (input: string | URL | Request) => {
    urls.push(String(input));
    return new Response(JSON.stringify({ data: catalog }));
  };
  const result = await buildTtsDeck(deck, fetcher as typeof fetch);
  assert.equal(urls.length, 4);
  assert.deepEqual(result.main, [
    { name: "Alpha", quantity: 1, imageUrl: "https://api.gatcg.com/cards/images/ed-a2.jpg", backImageUrl: null, cardId: "card-a" },
    { name: "Alpha", quantity: 2, imageUrl: "https://api.gatcg.com/cards/images/ed-a1.jpg", backImageUrl: null, cardId: "card-a" },
    { name: "Missing", quantity: 2, imageUrl: null, backImageUrl: null, cardId: null },
    { name: "Evil", quantity: 1, imageUrl: null, backImageUrl: null, cardId: null },
    { name: "Flip", quantity: 1, imageUrl: "https://api.gatcg.com/cards/images/ed-f.jpg", backImageUrl: "https://api.gatcg.com/cards/images/ed-fb.jpg", cardId: "card-f" },
  ]);
  assert.deepEqual(result.sideboard, []);
  assert.deepEqual(result.song, []);
});

test("a failing card lookup gives a null image, not an error", async () => {
  const result = await buildTtsDeck(deck, (async () => { throw new Error("down"); }) as typeof fetch);
  assert.equal(result.main[0]!.imageUrl, null);
  assert.equal(result.main.reduce((sum, line) => sum + line.quantity, 0), 7);
});


test("buildTtsDeck keeps Song cards separate and falls back to published spoiler art", async () => {
  const songImages = [
    ["Chromatic", "chromatic.png"],
    ["Aiss Yustera", "aiss-yustera.png"],
    ["Let My Thunder Be Heard", "let-my-thunder-be-heard.png"],
    ["Skyward Requiem", "skyward-requiem.png"],
    ["Angel in Disguise", "angel-in-disguise.png"],
    ["Re:Spark", "re-spark.png"],
  ] as const;
  const song = songImages.map(([card]) => ({ card, quantity: 1 }));
  const deckWithSong = { ...deck, decklist: { ...deck.decklist, song } };
  const result = await buildTtsDeck(deckWithSong, async () => Response.json({ data: catalog }));
  assert.deepEqual(result.song, songImages.map(([name, file]) => ({
    name, quantity: 1, imageUrl: `https://fanofin.site/images/spoilers/${file}`,
    backImageUrl: null, cardId: null,
  })));
  for (const [, file] of songImages) {
    const png = await readFile(new URL(`../../app/public/images/spoilers/${file}`, import.meta.url));
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
  assert.equal(result.main.some(line => line.name === "Chromatic"), false);

  const official = { name: "Chromatic", uuid: "card-song", editions: [{ uuid: "ed-song", image: "/cards/images/ed-song.jpg" }] };
  const released = await buildTtsDeck(deckWithSong, async () => Response.json({ data: [official] }));
  assert.equal(released.song[0]?.imageUrl, "https://api.gatcg.com/cards/images/ed-song.jpg");
});
