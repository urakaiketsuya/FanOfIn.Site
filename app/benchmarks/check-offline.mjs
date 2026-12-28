// Run from app after a production build: node benchmarks/check-offline.mjs [dist]
import { checkUpdate } from "./check-update.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { chromium, webkit } from "playwright";

const dist = resolve(process.argv[2] ?? "dist");
const packed = readFileSync(resolve(dist, "catalog/cards-v2.bin"));
const lines = gunzipSync(packed).toString().split("\n");
const header = JSON.parse(lines[0]);
const nextDate = new Date(Date.parse(header.generatedAt) + 86400000).toISOString();
const extra = { ...JSON.parse(lines[1])[0], uuid: "offline-reconnect", slug: "offline-reconnect", name: "Offline Reconnect" };
const update = gzipSync(JSON.stringify({ ...header, generatedAt: nextDate, count: 1 }) + "\n" + JSON.stringify([extra]));
let secondRelease = false;
let offline = false, changed = false, downloads = 0, failInstall = false;

// A disconnected server in addition to browser offline mode ensures that no
// worker or HTTP-cache fallback can silently depend on a working origin.
let catalogGate;
const server = createServer(async (req, res) => {
  if (offline) return req.socket.destroy();
  const path = new URL(req.url, "http://localhost").pathname;
  res.setHeader("Cache-Control", "no-store");
  if (path === "/fixture") return res.writeHead(200, { "Content-Type": "text/html" }).end("<title>Install</title>");
  if (failInstall && path.startsWith("/assets/CardDetail-")) return res.writeHead(503).end();
  if (path === "/catalog/cards-v2.bin") {
    downloads++;
    await catalogGate;
    return res.end(changed ? update : packed);
  }
  if (path === "/data/manifest.json") {
    return res.end(JSON.stringify({ "card-catalog": changed ? nextDate : header.generatedAt }));
  }
  if (path === "/online-only") return res.writeHead(404).end("online 404");
  if (path === "/v1/me/collection") return res.end("private");
  if (path === "/sw.js" || /^\/assets\/[\w.-]+\.(js|css)$/.test(path)) {
    try {
      const body = readFileSync(resolve(dist, "." + path));
      res.setHeader("Content-Type", path.endsWith(".css") ? "text/css" : "text/javascript");
      if (secondRelease && path === "/sw.js") {
        return res.end(body.toString().replace("data-offline-shell", "data-offline-shell data-release-b").replace(/"version":"[0-9a-f]{20}"/, '"version":"0123456789abcdef0123"'));
      }
      return res.end(body);
    } catch { return res.writeHead(404).end(); }
  }
  if (path === "/" || path === "/cards/" || path === "/account" || path === "/cards/abiding-figures") {
    res.setHeader("Content-Type", "text/html");
    return res.end(readFileSync(resolve(dist, "index.html")));
  }
  res.writeHead(404).end();
});

async function checkCatalogRecovery(browser, origin, width) {
  downloads = 0;
  const context = await browser.newContext({ viewport: { width, height: 820 }, isMobile: width === 375 });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.pathname === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
    return route.abort();
  });
  const page = await context.newPage();
  let release;
  catalogGate = new Promise(resolve => { release = resolve; });
  try {
    // Force the individual card request to fail before publishing any cards.
    await page.goto(origin + "/cards/abiding-figures", { waitUntil: "domcontentloaded" });
    await page.getByText("Card data unavailable", { exact: true }).waitFor();
    await page.evaluate(() => { window.coldStart = true; });
  } finally {
    release();
    catalogGate = undefined;
  }
  await page.getByRole("heading", { name: "Abiding Figures", exact: true }).first().waitFor();
  assert.ok(await page.evaluate(() => window.coldStart), "detail recovery reloaded the document");
  assert.equal(downloads, 1);

  // Drop a page without changing the sync marker, then start a new document.
  await page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("gatcg-explorer");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction("cardPages", "readwrite");
        const store = tx.objectStore("cardPages");
        store.delete(1);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  });
  await page.close();
  const browse = await context.newPage();
  await browse.goto(origin + "/cards/", { waitUntil: "domcontentloaded" });
  await browse.waitForFunction(count => [...document.querySelectorAll('[role="status"]')].some(el =>
    parseInt(el.textContent.replaceAll(",", "")) >= count), header.count);
  assert.equal(downloads, 2, "missing page did not trigger a same-date download");
  await context.close();
  console.log(width, "Cold detail recovery and same-publication catalog repair passed");
}

async function checkInterruptedInstall(browser, origin) {
  const page = await browser.newPage();
  await page.goto(origin + "/fixture");
  await page.evaluate(() => caches.open("unrelated"));
  failInstall = true;
  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.register("/sw.js");
    const worker = registration.installing;
    return new Promise(resolve => {
      worker.onstatechange = () => {
        if (["redundant", "activated"].includes(worker.state)) resolve(worker.state);
      };
    });
  });
  assert.equal(state, "redundant");
  assert.equal(await page.evaluate(async () => {
    const name = (await caches.keys()).find(key => key.startsWith("fanofin-shell-"));
    return (await (await caches.open(name)).keys()).length;
  }), 0);
  failInstall = false;
  await page.evaluate(() => navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.ok(await page.evaluate(() => caches.has("unrelated")));
  await page.close();
  console.log("Interrupted install, atomic retry and unrelated cache preservation passed");
}

async function exercise(browser, width, origin) {
  offline = changed = false;
  downloads = 0;
  const context = await browser.newContext({ viewport: { width, height: 820 }, isMobile: width === 375, hasTouch: width === 375 });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (!offline && url.pathname === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
    return route.abort();
  });
  const open = async path => {
    const page = await context.newPage();
    page.on("pageerror", e => console.error(e.message));
    const response = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    if (offline) assert.ok(response.fromServiceWorker(), path);
    return page;
  };
  const initial = await open("/cards/");
  await initial.waitForFunction(count => [...document.querySelectorAll('[role="status"]')].some(el =>
    parseInt(el.textContent.replaceAll(",", "")) >= count), header.count);
  await initial.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(downloads, 1);
  offline = true;
  await context.setOffline(true);
  // Card detail has never been loaded and the installing tab has not reloaded.
  const first = initial.locator(".catalog-card-grid article a").first();
  await first.waitFor();
  const name = (await first.getAttribute("aria-label")).replace(/^Open /, "");
  await first.press("Enter");
  await initial.getByRole("heading", { name, exact: true }).first().waitFor();
  await initial.close();

  const home = await open("/");
  const browse = home.getByRole("link", { name: "Browse cards", exact: true }).first();
  await browse.waitFor();
  assert.ok((await browse.boundingBox()).height >= 48);
  await browse.press("Enter");
  const search = home.getByLabel("Search cards and filters", { exact: true });
  await home.getByRole("button", { name: "Filters", exact: true }).press("Enter");
  const dialog = home.getByRole("dialog");
  await dialog.getByLabel("Search by artist").fill("No such offline artist");
  await dialog.getByRole("button", { name: "Show 0 cards" }).click();
  await home.getByText("No matching cards", { exact: true }).waitFor();
  await home.getByRole("button", { name: "Clear filters" }).first().click();
  await search.fill("Dungeon Guide");
  await search.press("Enter");
  await home.locator('.catalog-card-grid a[href^="/cards/dungeon-guide"]').first().waitFor();
  await home.close();

  const filtered = await open("/cards/?q=Dungeon+Guide#results");
  const link = filtered.locator('.catalog-card-grid a[href^="/cards/dungeon-guide"]').first();
  await link.waitFor();
  assert.equal(new URL(filtered.url()).hash, "#results");
  assert.equal(await filtered.getByLabel("Search cards and filters", { exact: true }).inputValue(), "Dungeon Guide");
  assert.equal(await filtered.evaluate(() => document.documentElement.scrollWidth), width);
  await link.press("Enter");
  const heading = filtered.getByRole("heading", { name: "Dungeon Guide", exact: true }).first();
  await heading.waitFor();
  await filtered.reload({ waitUntil: "domcontentloaded" });
  await heading.waitFor();
  await filtered.close();

  const page = await open("/tournaments");
  await page.getByRole("heading", { name: "This page is unavailable offline" }).waitFor();
  const recover = page.getByRole("link", { name: "Browse cards", exact: true });
  assert.ok((await recover.boundingBox()).height >= 48);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await recover.press("Enter");
  await page.getByLabel("Search cards and filters", { exact: true }).waitFor();
  await page.goBack();
  await recover.waitFor();
  await page.goForward();
  await page.getByLabel("Search cards and filters", { exact: true }).waitFor();
  const bypass = await page.evaluate(async () => Promise.all([
    "/assets/missing.js", "/data/manifest.json", "/v1/me/collection", "/catalog/cards-v2.bin", "/images/missing.jpg",
  ].map(path => fetch(path).then(() => false, () => true))));
  assert.ok(bypass.every(Boolean));

  // Playwright transport emulation can leave navigator.onLine true in fresh tabs.
  // Exercise a real browser offline → online event as well as the network outage.
  const cdp = await context.newCDPSession(page);
  const setConnection = offline => cdp.send("Network.overrideNetworkState", {
    offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  await setConnection(true);
  changed = true;
  offline = false;
  await context.setOffline(false);
  await setConnection(false);
  await page.waitForFunction(count => [...document.querySelectorAll('[role="status"]')].some(el =>
    parseInt(el.textContent.replaceAll(",", "")) >= count), header.count + 1);
  const query = page.getByLabel("Search cards and filters", { exact: true });
  await query.fill(extra.name);
  await query.press("Enter");
  await page.locator('.catalog-card-grid a[href^="/cards/offline-reconnect"]').first().waitFor();
  assert.equal(downloads, 2);
  for (const method of ["GET", "POST"]) {
    assert.equal(await page.evaluate(method => fetch("/v1/me/collection", { method }).then(r => r.text()), method), "private");
  }
  const paths = await page.evaluate(async () => {
    const names = await caches.keys();
    const shell = await caches.open(names.find(name => name.startsWith("fanofin-shell-")));
    return (await shell.keys()).map(request => new URL(request.url).pathname);
  });
  assert.ok(paths.length && paths.every(path => /^\/assets\/.*\.(js|css)$/.test(path)));
  assert.equal((await page.goto(origin + "/online-only")).status(), 404);
  await context.close();
  console.log(width, paths.length, "shell assets, offline search, detail, recovery, network bypass and reconnect passed");
}

async function mobile(engine, profile) {
  const { checkMobile } = await import("./check-mobile.mjs");
  const browser = await engine.launch();
  try {
    offline = secondRelease = false;
    await checkMobile(browser, profile, "http://127.0.0.1:" + server.address().port, header.count,
      value => { offline = value; }, () => { secondRelease = true; });
  } finally {
    await browser.close();
  }
}

async function regression(origin) {
  const browser = await chromium.launch();
  try {
    await checkInterruptedInstall(browser, origin);
    for (const width of [375, 1366]) await checkCatalogRecovery(browser, origin, width);
    for (const width of [375, 1366]) {
      secondRelease = false;
      await checkUpdate(browser, origin, width, () => { secondRelease = true; });
    }
    secondRelease = false;
    for (const width of [375, 1366]) await exercise(browser, width, origin);
  } finally {
    await browser.close();
  }
}

try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  if (process.argv.includes("--mobile")) {
    await mobile(webkit, "iPhone 13");
    await mobile(chromium, "Pixel 7");
  } else {
    await regression("http://127.0.0.1:" + server.address().port);
  }
} finally {
  server.close();
}
