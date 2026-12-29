import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

test("rollback packaging accepts only the clean workflow pin and seals a readable tar", t => {
  const cwd = mkdtempSync(join(tmpdir(), "rollback-pack-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const action = readFileSync(new URL("../../.github/actions/rollback-artifact/action.yml", import.meta.url), "utf8");
  const revision = action.match(/ref: ([a-f0-9]{40})/)[1];
  const site = join(cwd, ".rollback-build/app/dist");
  mkdirSync(join(site, "data/omnidex"), { recursive: true });
  const write = (path, data) => writeFileSync(join(site, path), data);
  const pack = () => execFileSync(process.execPath, [fileURLToPath(new URL("../package-rollback.mjs", import.meta.url))], { cwd, stdio: "pipe" });
  const metadata = { revision, dirty: false, builtAt: new Date().toISOString() };
  write("index.html", "test");
  write("sw.js", 'const config = {"assets":["/index.html"],"version":"test"};');
  write("data/manifest.json", '{"card-catalog":"1","omnidex-browse":"2"}');
  write("data/card-catalog.json", '{"generatedAt":"1"}');
  write("data/omnidex/browse.json.bin", gzipSync('{"generatedAt":"2"}'));
  for (const overrides of [{ revision: "0".repeat(40) }, { dirty: true }]) {
    write("release.json", JSON.stringify({ ...metadata, ...overrides }));
    assert.throws(pack);
  }
  write("release.json", JSON.stringify(metadata));
  pack();
  const name = "pages-" + revision + ".tar.gz";
  const archive = join(cwd, "dist/rollback", name);
  const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");
  assert.equal(readFileSync(archive + ".sha256", "utf8"), hash + "  " + name + "\n");
  assert.deepEqual(JSON.parse(execFileSync("tar", ["-xzOf", archive, "./release.json"])), metadata);
});
