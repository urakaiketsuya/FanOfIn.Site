// Run from app after npm run build. No installation or signed-in profile required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import sharp from "sharp";
import { preview } from "vite";

const manifest = JSON.parse(await readFile("dist/manifest.webmanifest", "utf8"));
assert.deepEqual([manifest.id, manifest.start_url, manifest.scope], ["/", "/", "/"]);
assert.equal(manifest.display, "standalone");
assert.equal(manifest.shortcuts[0].url, "/cards/");
for (const size of [192, 512]) {
  assert.ok(manifest.icons.some(icon => icon.purpose === "any" && icon.sizes === `${size}x${size}`));
}
assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
for (const icon of manifest.icons) {
  const image = sharp("dist" + icon.src);
  const { width, height, format } = await image.metadata();
  assert.equal(icon.sizes, `${width}x${height}`);
  assert.equal(icon.type, "image/" + format);
  assert.ok((await image.stats()).isOpaque);
  if (icon.purpose !== "maskable") continue;
  // Every foreground pixel must fit inside the central 80%-diameter circle.
  const pixels = await image.removeAlpha().raw().toBuffer();
  const background = pixels.subarray(0, 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) <= width * 0.4) continue;
      const offset = (y * width + x) * 3;
      assert.ok(pixels.subarray(offset, offset + 3).equals(background), "Mask clips the logo");
    }
  }
}

// Exercise a generated card detail page too, without pinning a particular card.
const firstCard = JSON.parse(await readFile("../data/card-catalog.json", "utf8")).cards[0];
const detail = `/cards/${firstCard.slug}/`;
assert.match(await readFile(`dist${detail}index.html`, "utf8"), /rel="manifest"/);

const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
try {
  const origin = server.resolvedUrls.local[0];
  const browser = await chromium.launch();
  try {
    for (const width of [375, 1366]) {
      const page = await browser.newPage({ viewport: { width, height: 820 }, isMobile: width === 375, hasTouch: width === 375 });
      const session = await page.context().newCDPSession(page);
      await page.context().route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
      for (const path of [manifest.start_url, manifest.shortcuts[0].url, detail]) {
        const url = new URL(path, origin).href;
        const response = await page.goto(url, { waitUntil: "domcontentloaded" });
        assert.equal(response.status(), 200);
        assert.equal(await page.locator('link[rel="manifest"]').count(), 1);
        assert.equal(await page.locator('meta[name="theme-color"]').getAttribute("content"), manifest.theme_color);
        assert.equal(await page.locator('link[rel="apple-touch-icon"]').getAttribute("href"), "/apple-touch-icon.png");
        const result = await session.send("Page.getAppManifest");
        assert.deepEqual(JSON.parse(result.data), manifest);
        assert.equal(result.manifest.startUrl, origin);
        assert.equal(result.manifest.scope, origin);
        assert.equal(result.manifest.shortcuts[0].url, new URL(manifest.shortcuts[0].url, origin).href);
        assert.equal(result.url, origin + "manifest.webmanifest");
        assert.deepEqual(result.errors, []);
        assert.match(result.manifest.display, /^(kStandalone|standalone)$/);
        const { installabilityErrors } = await session.send("Page.getInstallabilityErrors");
        assert.deepEqual(installabilityErrors, []);
        await page.locator("main").first().waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        console.log(width, path, "installability checks passed");
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
