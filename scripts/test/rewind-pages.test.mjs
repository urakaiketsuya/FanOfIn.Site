import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import { escapeHtml } from "../discovery-social-image.mjs";

const root = new URL("../../app/dist/", import.meta.url);
const read = file => readFileSync(new URL(file, root), "utf8");
assert.match(read("rewind.css"), /\.discovery-entry/);
const { names, years } = JSON.parse(read("rewind-data/index.json"));

for (const [year, ids] of Object.entries(years)) {
  test(year + " public previews are personalized without JavaScript", async () => {
    const shards = new Map();
    for (const id of ids) {
      const key = id % 64;
      if (!shards.has(key)) shards.set(key, JSON.parse(read(`rewind-data/${year}-${key}.json`)));
      const r = shards.get(key)[id];
      const path = `rewind/${year}/${id}/`;
      const html = read(path + "index.html");
      const url = "https://fanofin.site/" + path;
      const name = escapeHtml(names[id]);
      for (const field of ["og:title", "twitter:title"]) {
        assert.ok(html.includes(`"${field}" content="${name} · Grand Archive ${r.events ? "" : "Judge "}Rewind ${year}"`), path);
      }
      for (const field of ["og:image", "twitter:image"]) {
        assert.ok(html.includes(`"${field}" content="${url}preview.jpg"`), path);
      }
      assert.ok(html.includes(`property="og:url" content="${url}"`), path);
      assert.ok(html.includes(`rel="canonical" href="${url}"`), path);
      if (r.events) assert.ok(html.includes(`${r.w}W  ${r.l}L  ${r.d}D`), path);
      else assert.ok(html.includes("Judge Rewind"));
      if (r.judging) {
        const judge = read(path + "judge/index.html");
        assert.ok(judge.includes(`${name} · Grand Archive Judge Rewind ${year}`));
        assert.ok(judge.includes(`${url}judge/preview.jpg`));
        assert.ok(judge.includes(`${r.judging.events} judged`));
        const info = await sharp(readFileSync(new URL(path + "judge/preview.jpg",root))).metadata();
        assert.deepEqual([info.width,info.height], [400,210]);
      }
      assert.ok(html.includes('name="robots" content="noindex"'), path);
      assert.ok(html.includes('type="module"'), path);
      assert.ok(html.includes('href="/rewind.css"'), path);
      assert.ok(!html.includes('application/ld+json'), path);
      const image = await sharp(readFileSync(new URL(path + "preview.jpg", root))).metadata();
      assert.deepEqual([image.format, image.width, image.height], ["jpeg", 400, 210]);
    }
  });
}
