// Run from app with node benchmarks/check-card-cache.mjs. No server or live data required.
import { chromium } from "playwright";
import { build } from "esbuild";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";

const bundle = await build({
  stdin: {
    contents: `
      export { liveQuery } from "dexie";
      export { db } from "./src/lib/db";
      export * from "./src/lib/db/cardCache";
      export { loadManifest } from "./src/lib/sync/publishedManifest";
      export { syncCards } from "./src/lib/sync/cards";
    `,
    resolveDir: process.cwd(),
  },
  define: { "import.meta.env": JSON.stringify({ PROD: true }), "import.meta.url": JSON.stringify("https://cache.test/client.js") },
  bundle: true, write: false, format: "iife", globalName: "cache",
});
const workerBundle = await build({
  entryPoints: ["src/lib/sync/catalog.worker.ts"], bundle: true, write: false,
  format: "esm", define: { "import.meta.env": JSON.stringify({ PROD: true }) },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  let workers = 0;
  let snapshots = 0;
  await page.context().route("**/*", route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/catalog.worker.ts") {
      // A blocked worker must fall back to the cooperative page implementation.
      if (++workers === 1) return route.abort();
      return route.fulfill({ contentType: "text/javascript", body: workerBundle.outputFiles[0].text });
    }
    if (path === "/catalog/cards-v2.bin") {
      snapshots++;
      const header = { version: 2, sets: [], generatedAt: "2026-02-07", count: 1 };
      const rows = [{ uuid: "10", name: "worker", slug: "worker10", editions: [], last_update: "2026-01-01" }];
      return route.fulfill({ body: gzipSync(JSON.stringify(header) + "\n" + JSON.stringify(rows)) });
    }
    return route.fulfill({ contentType: "text/html", body: "<main></main>" });
  });
  await page.goto("https://cache.test/");
  await page.evaluate(() => {
    window.fetch = async () => Response.json(window.manifest ?? {});
  });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  await page.evaluate(async () => {
    const { db, readCachedCards, findCachedCard, installCatalog, syncCards } = window.cache;
    function check(condition, message) {
      if (!condition) throw new Error(message);
    }
    const card = (uuid, name, last_update = "2026-01-01") =>
      ({ uuid, name, slug: name + uuid, editions: [], last_update });
    const snapshot = (day, cards) => ({ generatedAt: "2026-02-0" + day, cards });
    // Dexie stores logical version 5 as native IndexedDB version 50.
    await new Promise((resolve, reject) => {
      const request = indexedDB.open("gatcg-explorer", 50);
      request.onupgradeneeded = () => {
        const old = request.result;
        const cards = old.createObjectStore("cards", { keyPath: "uuid" });
        for (const field of ["name", "slug", "last_update"]) cards.createIndex(field, field);
        for (const field of ["classes", "types", "subtypes", "elements"]) cards.createIndex(field, field, { multiEntry: true });
        cards.put(card("0", "legacy"));
        cards.put(card("1", "newer", "2026-01-31"));
        const meta = old.createObjectStore("syncMeta", { keyPath: "key" });
        meta.put({ key: "cards", cursor: "2026-01-31", lastSyncedAt: "2026-01-31" });
        for (const name of ["prices", "published", "omnidexEvents", "featuredSets"]) {
          old.createObjectStore(name, { keyPath: name === "featuredSets" ? "uuid" : name === "omnidexEvents" ? "id" : "key" });
        }
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
      request.onerror = () => reject(request.error);
    });
    check((await findCachedCard("slug", "legacy0")).uuid === "0", "offline upgrade");
    const rows = Array.from({ length: 205 }, (_, i) => card(String(i + 1), "common"));
    await installCatalog(snapshot(1, rows));
    check(await db.cardPages.count() === 5 && await db.cards.count() === 0, "page packing");
    check((await readCachedCards()).length === 206, "preserve missing legacy card");
    check((await findCachedCard("name", "newer")).uuid === "1", "newer API data");
    check((await findCachedCard("name", "common")).uuid === "10", "UUID ordering");
    // Keep the publication date fixed. Missing pages must bypass both date
    // guards, including the one inside the install transaction.
    for (const key of [1, 4]) {
      const lost = (await db.cardPages.get(key)).cards;
      await db.cardPages.delete(key);
      check((await readCachedCards()).length === 206 - lost.length, "partial snapshot masked by memory");
      await installCatalog(snapshot(1, rows));
      const recovered = await readCachedCards();
      check(new Set(recovered.map(c => c.uuid)).size === 206, "incomplete same-date repair");
      check((await findCachedCard("slug", lost[0].slug))?.uuid === lost[0].uuid, "slug index not restored");
    }
    const legacyMarker = { key: "cards-published", lastSyncedAt: "2026-02-01", cursor: null };
    await db.syncMeta.delete("cards-paged");
    await db.syncMeta.put(legacyMarker);
    check((await readCachedCards()).length === 206, "unverified legacy pages unavailable offline");
    await installCatalog(snapshot(1, rows));
    check(!await db.syncMeta.get("cards-published"), "legacy client would skip bootstrap");
    check((await db.syncMeta.get("cards-paged")).pageCount === 5, "legacy marker not upgraded");
    check((await findCachedCard("name", "newer")).uuid === "1", "repair lost newer API data");
    // Start on the committed in-memory rows. An incremental write must still
    // invalidate the active catalog even when no page scan was needed.
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("live catalog did not refresh")), 5000);
      let updating = false;
      const subscription = window.cache.liveQuery(readCachedCards).subscribe({
        next(cards) {
          if (!updating) {
            updating = true;
            db.cards.put(card("10", "renamed")).catch(reject);
          } else if (cards.some(c => c.uuid === "10" && c.name === "renamed")) {
            clearTimeout(timer);
            subscription.unsubscribe();
            resolve();
          }
        },
        error: reject,
      });
    });
    check(!await findCachedCard("slug", "common10"), "shadow stale slug");
    check((await findCachedCard("name", "common")).uuid === "100", "shadow stale name");
    await db.syncMeta.put(legacyMarker);
    const original = db.syncMeta.put;
    db.syncMeta.put = () => { throw new Error("forced rollback"); };
    try {
      await installCatalog(snapshot(2, [card("2", "early"), card("99", "late")]));
      throw new Error("missing rollback");
    } catch (error) {
      check(error.message === "forced rollback", error.message);
    } finally {
      db.syncMeta.put = original;
    }
    check((await db.syncMeta.get("cards-published"))?.lastSyncedAt === legacyMarker.lastSyncedAt, "lost legacy marker on abort");
    check(!await findCachedCard("name", "early") && !await findCachedCard("name", "late"), "rollback across page batches");
    check((await findCachedCard("name", "renamed")).uuid === "10", "rollback changes");
    check((await db.syncMeta.get("cards-paged")).lastSyncedAt === "2026-02-01", "rollback marker");
    await installCatalog(snapshot(2, rows));
    check((await findCachedCard("slug", "common10")).name === "common", "equal timestamp repair on retry");
    await Promise.all([installCatalog(snapshot(4, [card("10", "latest")])), installCatalog(snapshot(3, rows))]);
    await installCatalog(snapshot(4, rows));
    check((await findCachedCard("name", "latest")).uuid === "10", "snapshot race and repeat");
    check((await db.syncMeta.get("cards")).cursor === "2026-01-31", "cursor preserved");
    window.manifest = { "card-catalog": "2026-02-04" };
    await window.cache.loadManifest(true);
    let downloads = 0;
    let packedRequests = 0;
    let compressed;
    window.fetch = async url => {
      if (typeof url !== "string") return Response.json({ data: [], has_more: false, total_cards: 0 });
      if (url === "/catalog/cards-v2.bin") {
        packedRequests++;
        return new Response(compressed ?? "broken gzip");
      }
      downloads++;
      return Response.json(snapshot(5, [card("10", "replacement")]));
    };
    await syncCards();
    check(downloads === 0 && packedRequests === 0, "unchanged publication was downloaded");
    window.manifest = { "card-catalog": "2026-02-05" };
    await window.cache.loadManifest(true);
    await syncCards();
    check(packedRequests === 1 && downloads === 1 && (await readCachedCards()).some(c => c.name === "replacement"), "changed publication");
    const WorkerClass = window.Worker;
    window.Worker = undefined;
    const decompress = window.DecompressionStream;
    window.DecompressionStream = undefined;
    window.manifest = {};
    await window.cache.loadManifest(true);
    await syncCards();
    check(packedRequests === 1 && downloads === 2, "unsupported decompression skipped fallback");
    window.DecompressionStream = decompress;

    const payload = async day => {
      const { generatedAt, cards } = snapshot(day, [card("10", "compact")]);
      const json = JSON.stringify({ version: 2, sets: [], generatedAt, count: cards.length }) + "\n" + JSON.stringify(cards);
      return new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
    };
    window.manifest = { "card-catalog": "2026-02-06" };
    await window.cache.loadManifest(true);
    compressed = await payload(4);
    await syncCards();
    check(downloads === 3, "a stale build asset bypassed the canonical catalog");
    compressed = await payload(6);
    await syncCards();
    check(downloads === 3 && (await findCachedCard("name", "compact")).uuid === "10", "compact refresh");

    window.Worker = WorkerClass;
    window.manifest = { "card-catalog": "2026-02-07" };
    await window.cache.loadManifest(true);
    let publication;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("worker did not notify live query")), 10000);
      const subscription = window.cache.liveQuery(readCachedCards).subscribe({
        next(cards) {
          if (!publication) {
            publication = syncCards();
            publication.catch(reject);
          } else if (cards.some(c => c.name === "worker")) {
            clearTimeout(timer);
            subscription.unsubscribe();
            resolve();
          }
        },
        error: reject,
      });
    });
    await publication;
    check((await findCachedCard("slug", "worker10")).uuid === "10", "worker slug lookup");
    const published = await readCachedCards();
    check(published.length === 206, "worker lost cached cards");
    check(await readCachedCards() === published, "unchanged worker snapshot read twice");
    await syncCards();
    check(downloads === 3 && packedRequests === 3, "unexpected main thread download");

    let interrupted = true;
    window.fetch = async url => {
      if (typeof url === "string") throw new Error("offline snapshot");
      check(url.searchParams.get("last_update") === "2026-01-31", "fallback cursor");
      if (url.searchParams.get("page") === "1") {
        return Response.json({ data: [card("10", "incremental", "2026-03-01")], total_cards: 2, has_more: true });
      }
      if (interrupted) throw new Error("page unavailable");
      return Response.json({ data: [card("11", "second", "2026-03-02")], total_cards: 2, has_more: false });
    };
    try {
      await syncCards();
      throw new Error("missing network failure");
    } catch (error) {
      check(error.message === "page unavailable", error.message);
    }
    check((await db.syncMeta.get("cards")).cursor === "2026-01-31", "cursor advanced before last page");
    interrupted = false;
    await syncCards();
    check((await readCachedCards()).length === 206, "incremental retry duplicated a card");
    check((await readCachedCards()).find(c => c.uuid === "10").name === "incremental", "API fallback");
    check((await db.syncMeta.get("cards")).cursor === "2026-03-02", "incremental cursor");
  });
  assert.equal(workers, 2, "one blocked startup and one real worker");
  assert.equal(snapshots, 1, "unchanged reloads skip the worker");
  console.log("Worker publication, notification, fallback, offline upgrade, rollback and retry passed.");
} finally {
  await browser.close();
}
