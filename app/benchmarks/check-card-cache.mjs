// Run from app with node benchmarks/check-card-cache.mjs. No server or live data required.
import { chromium } from "playwright";
import { build } from "esbuild";

const bundle = await build({
  stdin: {
    contents: `
      export { db } from "./src/lib/db";
      export * from "./src/lib/db/cardCache";
      export { syncCards } from "./src/lib/sync/cards";
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, format: "iife", globalName: "cache",
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: "<main></main>" }));
  await page.goto("https://cache.test/");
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
    const rows = Array.from({ length: 105 }, (_, i) => card(String(i + 1), "common"));
    await installCatalog(snapshot(1, rows));
    check(await db.cardPages.count() === 3 && await db.cards.count() === 0, "page packing");
    check((await readCachedCards()).length === 106, "preserve missing legacy card");
    check((await findCachedCard("name", "newer")).uuid === "1", "newer API data");
    check((await findCachedCard("name", "common")).uuid === "10", "UUID ordering");
    await db.cards.put(card("10", "renamed"));
    check(!await findCachedCard("slug", "common10"), "shadow stale slug");
    check((await findCachedCard("name", "common")).uuid === "100", "shadow stale name");
    const original = db.syncMeta.put;
    db.syncMeta.put = () => { throw new Error("forced rollback"); };
    try {
      await installCatalog(snapshot(2, rows));
      throw new Error("missing rollback");
    } catch (error) {
      check(error.message === "forced rollback", error.message);
    } finally {
      db.syncMeta.put = original;
    }
    check((await findCachedCard("name", "renamed")).uuid === "10", "rollback changes");
    check((await db.syncMeta.get("cards-published")).lastSyncedAt === "2026-02-01", "rollback marker");
    await installCatalog(snapshot(2, rows));
    check((await findCachedCard("slug", "common10")).name === "common", "equal timestamp repair on retry");
    await Promise.all([installCatalog(snapshot(4, [card("10", "latest")])), installCatalog(snapshot(3, rows))]);
    await installCatalog(snapshot(4, rows));
    check((await findCachedCard("name", "latest")).uuid === "10", "snapshot race and repeat");
    check((await db.syncMeta.get("cards")).cursor === "2026-01-31", "cursor preserved");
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
    check((await readCachedCards()).length === 106, "incremental retry duplicated a card");
    check((await readCachedCards()).find(c => c.uuid === "10").name === "incremental", "API fallback");
    check((await db.syncMeta.get("cards")).cursor === "2026-03-02", "incremental cursor");
  });
  console.log("IndexedDB upgrade, overlay, rollback, retry, competing snapshots and API fallback passed.");
} finally {
  await browser.close();
}
