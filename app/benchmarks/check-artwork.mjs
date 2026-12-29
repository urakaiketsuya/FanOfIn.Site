// From app: node benchmarks/check-artwork.mjs [dist]. All image responses are local.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { chromium } from "playwright";

const dist = resolve(process.argv[2] ?? "dist");
const jpg = readFileSync("../scripts/assets/match-social/0seklknd8d.jpg");
const small = readFileSync("public/images/spoilers/chromatic.webp");
let localRequests = 0;
const server = createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.url === "/fixture") return res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Artwork</title>");
  if (req.url === "/sw.js" || /^\/assets\/[\w.-]+\.(js|css)$/.test(req.url)) {
    res.setHeader("Content-Type", req.url.endsWith(".css") ? "text/css" : "text/javascript");
    return res.end(readFileSync(resolve(dist, "." + req.url)));
  }
  if (req.url.startsWith("/images/spoilers/")) {
    localRequests++;
    res.setHeader("Cache-Control", "public, max-age=600");
    res.setHeader("Content-Type", "image/webp");
    const size = req.url.includes("/large") ? 1024 * 1024 : small.length;
    res.setHeader("Content-Length", size);
    return res.end(Buffer.concat([small], size));
  }
  res.writeHead(404).end();
});

async function check(browser, origin, width) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, isMobile: width === 375, hasTouch: width === 375 });
  let offline = false;
  let release, started;
  const pending = new Promise(resolve => { release = resolve; });
  const downloading = new Promise(resolve => { started = resolve; });
  const remote = "https://api.gatcg.com/cards/images/";
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(origin + "/fixture");
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    localStorage.setItem("collection-save:fixture", "draft");
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);

  const load = urls => page.evaluate(async urls => {
    await Promise.all(urls.map(url => {
      const image = new Image();
      image.src = url;
      return image.decode();
    }));
  }, urls);
  const cacheName = "fanofin-artwork-v1";
  assert.equal(await page.evaluate(name => caches.has(name), cacheName), false);
  const entries = () => page.evaluate(async name => (await (await caches.open(name)).keys()).map(key =>
    [key.url, Number(key.headers.get("X-Artwork-Bytes"))]), cacheName);
  const waitFor = async url => {
    const deadline = Date.now() + 15000;
    while (!(await entries()).some(([key]) => key === url)) {
      assert.ok(Date.now() < deadline, "Artwork write timed out: " + url);
      await page.waitForTimeout(50);
    }
  };
  const card = remote + "sample.jpg";
  const local = origin + "/images/spoilers/chromatic.webp";
  // Test a normal cache hit before request routing forces reload mode.
  await load([local]);
  await waitFor(local);
  const before = localRequests;
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  await page.goto(origin + "/fixture");
  await load([local]);
  assert.equal(localRequests, before);
  await context.route("**/*", async route => {
    const request = route.request();
    if (offline) return route.abort();
    if (request.url().startsWith(origin)) return route.continue();
    if (!request.url().startsWith(remote)) return route.abort();
    const path = request.url().slice(remote.length);
    if (path === "slow.jpg") {
      started();
      await pending;
    }
    const policy = path === "private.jpg" ? "private" : path === "secret.jpg" ? "no-store" : "public, max-age=3600";
    return route.fulfill({ body: path === "huge.jpg" ? Buffer.concat([jpg], 1048577) : jpg,
      headers: { "Content-Type": "image/jpeg", "Access-Control-Allow-Origin": "*", "Cache-Control": policy } });
  });
  await load([card, ...["private.jpg", "secret.jpg", "huge.jpg", "sample.jpg?token=abc"].map(file => remote + file)]);
  await waitFor(card);
  await waitFor(local);
  assert.deepEqual((await entries()).sort(), [[card, jpg.length], [local, small.length]].sort());
  offline = true;
  await context.setOffline(true);
  await page.goto(origin + "/settings");
  await load([card, local]);
  // A download begun before clearing should not recreate the cache.
  offline = false;
  await context.setOffline(false);
  const slow = load([remote + "slow.jpg"]);
  await downloading;
  const clear = page.getByRole("button", { name: "Clear artwork" });
  await clear.waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  assert.ok((await clear.boundingBox()).height >= 48);
  await page.evaluate(() => {
    caches.delete = async () => {
      delete caches.delete;
      throw new Error("Simulated storage failure");
    };
  });
  await clear.press("Enter");
  await page.getByText("Could not clear artwork. Try again.").waitFor();
  await clear.press("Enter");
  await page.getByText("No artwork saved").waitFor();
  release();
  await slow;
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(name => caches.has(name), cacheName), false);
  offline = true;
  await context.setOffline(true);
  assert.equal(await page.evaluate(() => localStorage.getItem("collection-save:fixture")), "draft");
  await page.reload();
  await page.getByText("No artwork saved").waitFor();
  if (width === 375) {
    offline = false;
    await context.setOffline(false);
    await page.goto(origin + "/fixture");
    // Chromium can mask quota overrides in StorageManager. Simulate the
    // estimate directly in this disposable service worker.
    const [worker] = context.serviceWorkers();
    await worker.evaluate(() => {
      navigator.storage.estimate = async () => ({ quota: 16 * 1024 * 1024, usage: 0 });
    });
    await load([origin + "/images/spoilers/pressure.webp"]);
    await page.waitForTimeout(250);
    assert.equal((await entries()).length, 0);
    await worker.evaluate(() => { delete navigator.storage.estimate; });
    for (const [prefix, count, limit] of [["tiny", 163, 160], ["large", 26, 24]]) {
      const paths = Array.from({ length: count }, (_, i) => origin + "/images/spoilers/" + prefix + i + ".webp");
      await load([paths[0]]);
      await waitFor(paths[0]);
      for (let i = 1; i < count; i += 8) await load(paths.slice(i, i + 8));
      const last = origin + "/images/spoilers/" + prefix + "last.webp";
      await load([last]);
      await waitFor(last);
      const rows = await entries();
      assert.equal(rows.length, limit);
      assert.ok(rows.every(([url]) => url !== paths[0]));
      assert.ok(rows.reduce((sum, [, size]) => sum + size, 0) <= 24 * 1024 * 1024);
    }
  }
  console.log(width, "artwork cache, privacy, offline display and clearing passed");
  await context.close();
}

const browser = await chromium.launch();
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  for (const width of [375, 1366]) await check(browser, "http://127.0.0.1:" + server.address().port, width);
} finally {
  await browser.close();
  server.close();
}
