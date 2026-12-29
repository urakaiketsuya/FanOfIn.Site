import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";

// Rotate only after the replacement passes both rollback and account-isolation tests.
const pinned = "9da67c1a93751e79e3c84c3f9ba8e6181ea381c2";
const site = resolve(".rollback-build/app/dist");
const read = path => readFileSync(resolve(site, path));
const metadata = JSON.parse(read("release.json"));
assert.equal(metadata.revision, pinned);
assert.equal(metadata.dirty, false);
assert.ok(Number.isFinite(Date.parse(metadata.builtAt)));
const worker = JSON.parse(read("sw.js").toString().split("\n")[0].slice("const config = ".length, -1));
assert.ok(worker.assets.length);
for (const asset of worker.assets) assert.ok(read("." + asset).length);
const manifest = JSON.parse(read("data/manifest.json"));
assert.equal(JSON.parse(read("data/card-catalog.json")).generatedAt, manifest["card-catalog"]);
assert.equal(JSON.parse(gunzipSync(read("data/omnidex/browse.json.bin"))).generatedAt, manifest["omnidex-browse"]);
const output = resolve("dist/rollback");
mkdirSync(output, { recursive: true });
const name = "pages-" + pinned + ".tar.gz";
const archive = resolve(output, name);
execFileSync("tar", ["-czf", archive, "-C", site, "."], {
  env: { ...process.env, COPYFILE_DISABLE: "1" },
});
const bytes = statSync(archive).size;
assert.ok(bytes < 1_000_000_000, "Rollback archive exceeds the Pages budget");
const hash = createHash("sha256");
for await (const chunk of createReadStream(archive)) hash.update(chunk);
writeFileSync(archive + ".sha256", hash.digest("hex") + "  " + name + "\n");
console.log({ revision: pinned, worker: worker.version, bytes, archive });
