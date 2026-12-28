import { chromium } from "playwright";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";

const dist = resolve(process.argv[2] ?? "dist");
const assets = resolve(dist, "assets");
const chunks = readdirSync(assets).filter(name => name.endsWith(".js"));
const sizes = chunks.map(name => readFileSync(resolve(assets, name)));
console.log({ chunks: chunks.length, bytes: sizes.reduce((n,b) => n+b.length, 0),
  gzip: sizes.reduce((n,b) => n+gzipSync(b).length, 0) });

// Use real HTTP compression for the legacy file. Playwright route.fulfill
// otherwise transfers all 22 MB through automation and skews cold-load timing.
const original = readFileSync(resolve(dist, "data/card-catalog.json"));
const publishedCount = JSON.parse(original.toString()).cards.length;
const compressed = gzipSync(original, { level: 9 });
const asset = resolve(dist, "catalog/cards-v1.bin");
const packed = statSync(asset, { throwIfNoEntry: false })?.isFile() ? readFileSync(asset) : null;
const server = createServer((request, response) => {
  if (request.url === "/data/card-catalog.json") {
    response.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" });
    response.end(compressed);
  } else if (request.url === "/catalog/cards-v1.bin" && packed) {
    response.writeHead(200, { "Content-Type": "application/octet-stream" });
    response.end(packed);
  } else response.writeHead(404).end();
});
const browser = await chromium.launch();
try {
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const local = `http://127.0.0.1:${server.address().port}`;
  for (const width of [375, 1366]) {
    for (let run = 0; run < Number(process.env.RUNS ?? 3); run++) {
      const page = await browser.newPage({ viewport: { width, height: 820 }, serviceWorkers: "block" });
      const session = await page.context().newCDPSession(page);
      const downloads = [];
      await page.route("**/*", route => {
        const { origin, pathname } = new URL(route.request().url());
        if (pathname === "/data/card-catalog.json" || pathname === "/catalog/cards-v1.bin") {
          if (origin !== local) return route.abort();
          downloads.push(pathname);
          return route.continue();
        }
        if (pathname === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
        if (origin !== local) return route.abort();
        const path = resolve(dist, "." + (pathname === "/cards" ? "/index.html" : pathname));
        return statSync(path, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path }) : route.abort();
      });
      await page.addInitScript(count => {
        const stages = window.stages = {};
        for (const method of ["get", "getAll", "put", "add"]) {
          const original = IDBObjectStore.prototype[method];
          IDBObjectStore.prototype[method] = function (...args) {
            if (method === "getAll" && this.name === "cardPages" && this.transaction.mode === "readonly") window.pageReads++;
            if (!["cards", "cardPages"].includes(this.name) || this.transaction.mode !== "readwrite") return original.apply(this, args);
            const stage = stages[method] ??= { count: 0, start: performance.now() };
            stage.count++;
            const request = original.apply(this, args);
            stage.queued = performance.now();
            request.addEventListener("success", () => { stage.done = performance.now(); });
            return request;
          };
        }
        window.pageReads = 0;
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (...args) {
          const tx = transaction.apply(this, args);
          if (tx.mode === "readwrite" && tx.objectStoreNames.contains("cards") && tx.objectStoreNames.contains("syncMeta")) {
            const start = window.syncStart = performance.now();
            tx.addEventListener("complete", () => { window.syncMs = performance.now() - start; });
          }
          return tx;
        };
        new MutationObserver((_, observer) => {
          if (!document.querySelector(".catalog-card-grid article")) return;
          observer.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => { window.gridMs = performance.now(); }));
        }).observe(document, { subtree: true, childList: true });
        new MutationObserver((_, observer) => {
          const ready = [...document.querySelectorAll('[role="status"]')].some(node => {
            const match = node.textContent.match(/^([\d,]+) cards$/);
            return match && Number(match[1].replaceAll(",", "")) >= count;
          });
          if (!ready) return;
          observer.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => { window.catalogMs = performance.now(); }));
        }).observe(document, { subtree: true, childList: true, characterData: true });
      }, publishedCount);
      await page.goto(local + "/cards", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.syncMs && window.gridMs && window.catalogMs);
      await page.waitForTimeout(1000);
      await session.send("HeapProfiler.collectGarbage");
      const heap = await session.send("Runtime.getHeapUsage");
      const result = await page.evaluate(() => {
        const timings = {};
        for (const [method, stage] of Object.entries(window.stages)) {
          const { count, start, queued, done } = stage;
          timings[method] = { count, offsetsMs: [start, queued, done].map(t => Math.round(t - window.syncStart)) };
        }
        const { gridMs, syncMs, catalogMs } = window;
        return { gridMs, syncMs, catalogMs, pageReads: window.pageReads, scrollWidth: document.documentElement.scrollWidth, timings };
      });
      // Wait for the incremental request too. Cached results can paint before
      // the refresh decides whether it needs another snapshot.
      const coldDownloads = downloads.splice(0);
      const incremental = page.waitForRequest(request => new URL(request.url()).pathname === "/cards/search");
      await page.reload({ waitUntil: "domcontentloaded" });
      await Promise.all([incremental, page.waitForFunction(() => window.catalogMs)]);
      const warmMs = await page.evaluate(() => window.catalogMs);
      console.log(JSON.stringify({ width, ...result, heapBytes: heap.usedSize, coldDownloads, warmMs, warmDownloads: downloads.length }));
      await page.close();
    }
  }
} finally {
  server.close();
  await browser.close();
}
