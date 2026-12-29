import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { assetJson } from "../src/assets";
import type { Env } from "../src/auth";

test("packed site assets retain the decoded size limit and reject corrupt streams", async t => {
  const env = { ASSET_BASE_URL: "https://assets.example" } as Env;
  const path = "/data/omnidex/events/1.json";
  let bytes = gzipSync('{"decklists":[]}');
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    assert.equal(url.pathname, path + ".bin");
    return new Response(bytes);
  });
  assert.deepEqual(await assetJson(env, path), { decklists: [] });
  bytes = gzipSync(JSON.stringify("x".repeat(5 * 1024 * 1024)));
  await assert.rejects(assetJson(env, path), /too large/);
  bytes = Buffer.from("invalid");
  await assert.rejects(assetJson(env, path));
});
