import { chromium } from "playwright";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

const dist = resolve(process.argv[2] ?? "dist");
const assets = resolve(dist, "assets");
const chunks = readdirSync(assets).filter(name => name.endsWith(".js"));
const sizes = chunks.map(name => readFileSync(resolve(assets, name)));
console.log({ chunks: chunks.length, bytes: sizes.reduce((n,b) => n+b.length, 0),
  gzip: sizes.reduce((n,b) => n+gzipSync(b).length, 0) });

const browser = await chromium.launch();
try {
  for (const width of [375, 1366]) {
    for (let run = 0; run < 3; run++) {
      const page = await browser.newPage({ viewport: { width, height: 820 }, serviceWorkers: "block" });
      const session = await page.context().newCDPSession(page);
      await page.route("**/*", route => {
        const { origin, pathname } = new URL(route.request().url());
        if (pathname === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
        if (origin !== "https://catalog.test") return route.abort();
        const path = resolve(dist, "." + (pathname === "/cards" ? "/index.html" : pathname));
        return statSync(path, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path }) : route.abort();
      });
      await page.addInitScript(() => {
        const transaction = IDBDatabase.prototype.transaction;
        IDBDatabase.prototype.transaction = function (...args) {
          const tx = transaction.apply(this, args);
          if (tx.mode === "readwrite" && tx.objectStoreNames.contains("cards") && tx.objectStoreNames.contains("syncMeta")) {
            const start = performance.now();
            tx.addEventListener("complete", () => { window.syncMs = performance.now() - start; });
          }
          return tx;
        };
        new MutationObserver((_, observer) => {
          if (!document.querySelector(".catalog-card-grid article")) return;
          observer.disconnect();
          requestAnimationFrame(() => requestAnimationFrame(() => { window.gridMs = performance.now(); }));
        }).observe(document, { subtree: true, childList: true });
      });
      await page.goto("https://catalog.test/cards", { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => window.syncMs && window.gridMs);
      await page.waitForTimeout(1000);
      await session.send("HeapProfiler.collectGarbage");
      const heap = await session.send("Runtime.getHeapUsage");
      console.log(width, await page.evaluate(() => [window.gridMs, window.syncMs, document.documentElement.scrollWidth]), heap.usedSize);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
