// Run from app with a real pre-PWA build and the candidate build on one origin.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { chromium } from "playwright";

assert(process.argv[2], "Usage: node benchmarks/check-rollback.mjs <legacy-dist> [candidate-dist]");
const legacy = resolve(process.argv[2]);
const candidate = resolve(process.argv[3] ?? "dist");
const catalog = readFileSync(resolve(candidate, "data/card-catalog.json"));
const { generatedAt, cards } = JSON.parse(catalog);
let build = legacy;
let offline = false;
let probe = false;
const scriptUnavailable = Promise.withResolvers();
const server = createServer((req, res) => {
  if (offline) return req.socket.destroy();
  const path = new URL(req.url, "http://localhost").pathname;
  res.setHeader("Cache-Control", "no-store");
  if (path === "/data/card-catalog.json") return res.end(catalog);
  if (path === "/data/manifest.json") return res.end(JSON.stringify({ "card-catalog": generatedAt }));
  if (path === "/sw.js" && probe) {
    res.on("finish", scriptUnavailable.resolve);
    return res.writeHead(503).end();
  }
  if (path === "/cards/") {
    res.setHeader("Content-Type", "text/html");
    if (probe) return res.end('<div id="root"></div><script type="module" src="/assets/index-test.js"></script>');
    return res.end(readFileSync(resolve(build, "index.html")));
  }
  if (path === "/sw.js" || path === "/catalog/cards-v2.bin" || /^\/assets\/[\w.-]+\.(js|css)$/.test(path)) {
    res.setHeader("Content-Type", path.endsWith(".css") ? "text/css" : path.endsWith(".js") ? "text/javascript" : "application/octet-stream");
    try { return res.end(readFileSync(resolve(build, "." + path))); }
    catch { return res.writeHead(404).end(); }
  }
  res.writeHead(404).end();
});

const browser = await chromium.launch();
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  const context = await browser.newContext();
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.pathname === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
    return route.abort();
  });

  async function visit(label, release, controlled) {
    build = release;
    const page = await context.newPage();
    const response = await page.goto(origin + "/cards/");
    assert.equal(response.fromServiceWorker(), controlled, label);
    if (offline) assert.equal(await page.locator("html[data-offline-shell]").count(), 1);
    await page.waitForFunction(count => [...document.querySelectorAll('[role="status"]')]
      .some(el => parseInt(el.textContent.replaceAll(",", "")) === count), cards.length);
    await page.waitForFunction(async ({ paged, count, date }) => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (paged ? !navigator.serviceWorker.controller : registration) return false;
      const read = request => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const db = await read(indexedDB.open("gatcg-explorer"));
      try {
        const tx = db.transaction(["cards", "syncMeta", ...(paged ? ["cardPages"] : [])]);
        const meta = tx.objectStore("syncMeta");
        const [rows, old, snapshot, pages] = await Promise.all([
          read(tx.objectStore("cards").count()), read(meta.get("cards-published")),
          read(meta.get("cards-paged")), paged && read(tx.objectStore("cardPages").count()),
        ]);
        return paged ? !old && !rows && pages > 0 && snapshot?.pageCount === pages && snapshot.lastSyncedAt === date
          : rows === count && old?.lastSyncedAt === date;
      } finally { db.close(); }
    }, { paged: build === candidate, count: cards.length, date: generatedAt });
    if (label === "baseline") await page.evaluate(() => localStorage.setItem("rollback-sentinel", "draft"));
    assert.equal(await page.evaluate(() => localStorage.getItem("rollback-sentinel")), "draft");
    console.log(label, cards.length);
    if (label === "upgrade") {
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
      return page;
    }
    await page.close();
  }

  await visit("baseline", legacy, false);
  const page = await visit("upgrade", candidate, false);
  // A temporary worker-script outage with old markup must retain the worker.
  probe = true;
  const probeResponse = await page.goto(origin + "/cards/?probe");
  assert.ok(probeResponse.fromServiceWorker(), "Probe must use the activated worker");
  await Promise.race([scriptUnavailable.promise, new Promise((_, reject) => {
    setTimeout(() => reject(new Error("No worker script probe")), 10000).unref();
  })]);
  assert(await page.evaluate(async () => !!await navigator.serviceWorker.getRegistration()));
  await page.close();
  probe = false;
  await visit("rollback", legacy, true);
  await visit("legacy restart", legacy, false);
  await visit("re-upgrade", candidate, false);
  offline = true;
  await context.setOffline(true);
  await visit("offline restart", candidate, true);

  // Only a reviewed PWA is eligible for operational rollback. The legacy
  // exercise above is a storage compatibility probe, never a deployment target.
  if (process.argv[4]) {
    const cacheKey = dir => {
      const source = readFileSync(resolve(dir, "sw.js"), "utf8");
      return "fanofin-shell-" + JSON.parse(source.split("\n")[0].slice("const config = ".length, -1)).version;
    };
    for (const target of [resolve(process.argv[4]), candidate]) {
      offline = false;
      await context.setOffline(false);
      const tab = await context.newPage();
      await tab.goto(origin + "/cards/");
      const previous = cacheKey(build);
      build = target;
      const next = cacheKey(build);
      assert.notEqual(previous, next);
      await tab.evaluate(async () => (await navigator.serviceWorker.ready).update());
      await tab.waitForFunction(async () => (await navigator.serviceWorker.ready).waiting?.state === "installed");
      assert.ok(await tab.evaluate(key => caches.has(key), previous));
      await tab.close();
      offline = true;
      await context.setOffline(true);
      const restarted = await context.newPage();
      await restarted.goto(origin + "/cards/");
      await restarted.locator("html[data-offline-shell]").waitFor();
      await restarted.waitForFunction(async ([oldKey, newKey]) => await caches.has(newKey) && !await caches.has(oldKey), [previous, next]);
      await restarted.waitForFunction(count => [...document.querySelectorAll('[role="status"]')]
        .some(el => parseInt(el.textContent.replaceAll(",", "")) === count), cards.length);
      assert.equal(await restarted.evaluate(() => localStorage.getItem("rollback-sentinel")), "draft");
      await restarted.close();
      console.log("Offline PWA activation", next, cards.length);
    }
  }
} finally {
  await browser.close();
  server.close();
}
