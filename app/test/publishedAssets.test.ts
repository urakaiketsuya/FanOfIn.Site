import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { copyPagesAssets } from "../pagesAssets";
import { fetchPublished } from "../src/lib/sync/fetchPublished";

test("Pages build and browser agree on packed and plain assets", async t => {
  const root = mkdtempSync(join(tmpdir(), "pages-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dist = join(root, "dist");
  mkdirSync(join(root, "app/public"), { recursive: true });
  writeFileSync(join(root, "app/public/CNAME"), "fanofin.site");
  const packed = ["analysis/deck-details/12", "omnidex/events/43", "shoutatyourdecks/decks/34"];
  const plain = ["manifest", "card-catalog", "analysis/archetype-taxonomy", "reference/cards"];
  for (const name of [...packed, ...plain]) {
    mkdirSync(join(root, "data", name, ".."), { recursive: true });
    writeFileSync(join(root, "data", name + ".json"), JSON.stringify({ name }));
  }
  copyPagesAssets(join(root, "app"), dist);
  assert.equal(readFileSync(join(dist, "CNAME"), "utf8"), "fanofin.site");
  t.mock.method(globalThis, "fetch", async (path: string) => {
    try { return new Response(readFileSync(join(dist, path))); }
    catch { return new Response(null, { status: 404 }); }
  });
  for (const name of [...packed, ...plain]) {
    const path = "/data/" + name + ".json";
    assert.deepEqual(await (await fetchPublished(path, {}, true)).json(), { name });
    assert.equal((await fetch(path)).ok, plain.includes(name));
  }
  assert.equal((await fetchPublished("/data/analysis/missing.json", {}, true)).status, 404);
  writeFileSync(join(dist, "data/analysis/deck-details/12.json.bin"), "damaged");
  await assert.rejects((await fetchPublished("/data/analysis/deck-details/12.json", {}, true)).json());
});

test("packed clients retry missing assets on legacy hosts and preserve fetch options", async t => {
  const calls: string[] = [];
  const init = { signal: new AbortController().signal, cache: "no-cache" as const };
  const path = "/data/omnidex/browse.json";
  let status = 404;
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    calls.push(url);
    assert.equal(options, init);
    return url === path ? Response.json({ events: [1] }) : new Response(null, { status });
  });
  for (status of [404, 410]) {
    assert.deepEqual(await (await fetchPublished(path, init, true)).json(), { events: [1] });
    assert.deepEqual(calls.splice(0), [path + ".bin", path]);
  }
  for (status of [403, 503]) {
    assert.equal((await fetchPublished(path, init, true)).status, status);
    assert.deepEqual(calls.splice(0), [path + ".bin"]);
  }
});
