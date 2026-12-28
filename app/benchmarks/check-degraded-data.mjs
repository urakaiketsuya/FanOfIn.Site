// Run from app after the production build. Only the local preview receives traffic.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({
  configFile: false, build: { outDir: process.argv[2] ?? "dist" },
  preview: { host: "127.0.0.1", port: 0 },
});
const origin = new URL(server.resolvedUrls.local[0]).origin;
let browser;
try {
  browser = await chromium.launch();
  for (const width of [375, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: 840 }, serviceWorkers: "block" });
    const errors = [];
    context.on("weberror", event => errors.push(event.error().message));
    let sets, catalogAvailable = false, signedIn = false;
    let releaseSets;
    const pendingSets = new Promise(resolve => { releaseSets = resolve; });
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/featured-sets") {
        await pendingSets;
        return sets ? route.fulfill({ json: sets }) : route.abort();
      }
      if (url.pathname.endsWith("/v1/auth/session")) return route.fulfill({ json: { user: signedIn ? { id: "test", displayName: "Test" } : null } });
      if (url.pathname.endsWith("/v1/me/collection")) return route.fulfill({ json: { userId: "test", entries: [], transactions: [] } });
      if (url.pathname.endsWith("/v1/me/decks")) return route.fulfill({ json: { decks: [] } });
      if (url.origin !== origin || url.pathname.startsWith("/api/")) return route.abort();
      if (!catalogAvailable && ["/catalog/cards-v2.bin", "/data/card-catalog.json"].includes(url.pathname)) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    const open = path => page.goto(origin + path, { waitUntil: "domcontentloaded" });
    const visible = text => page.getByText(text, { exact: true }).first().waitFor();
    async function layout() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
    }

    await open("/cards/promos");
    await visible("Card sync failed. Reload to retry.");
    catalogAvailable = true;
    for (const path of ["/cards/promos", "/cards/banlist", "/card-discovery"]) {
      await open(path);
      await visible("Showing saved card data. Updates unavailable.");
      assert.equal(await page.getByText(/Card sync failed|Card catalog refresh failed/).count(), 0);
      if (path === "/cards/promos") await page.getByText(/^[1-9][\d,]* printings$/).first().waitFor();
      await layout();
    }

    await open("/sets");
    await page.getByText("Browse expansions and the cards printed in each one.").waitFor();
    await visible("Loading…");
    assert.equal(await page.getByText("No sets found.").count(), 0);
    releaseSets();
    await visible("Sets could not load.");
    assert.equal(await page.getByText("No sets found.").count(), 0);
    const retry = page.getByRole("button", { name: "Retry sets" });
    const box = await retry.boundingBox();
    assert.ok(box && box.height >= 48 && box.width >= 48);
    await layout();
    sets = [{ uuid: "test", name: "Test expansion", image: "/test.png", sets: [] }];
    await retry.press("Enter");
    await visible("Test expansion");
    sets = undefined;
    await page.reload();
    await visible("Showing saved sets. Updates unavailable.");
    await visible("Test expansion");
    sets = [];
    await retry.click();
    await visible("No sets found.");
    assert.equal(await page.getByText("Test expansion").count(), 0);

    // Use the real compressed event file. No live Omnidex requests are allowed.
    await open("/events/70838");
    await visible("Hans Arena Wednesday Weekly");
    await page.getByRole("tab", { name: /Results/ }).click();
    await visible("Standings (4 players)");
    await layout();
    await open("/events/999999999");
    await visible("Event unavailable");
    // An unavailable incremental API must not disable importing from a complete snapshot.
    signedIn = true;
    await open("/collection?tab=import");
    await page.getByLabel("Collection import text").fill("1,Business Card\n2,Dungeon Guide");
    await page.getByRole("button", { name: "Review import" }).click();
    const review = page.getByRole("dialog");
    await review.getByText("2 quantity changes").waitFor();
    await review.getByText("Business Card", { exact: true }).first().waitFor();
    await layout();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "catalog recovery, set retry/cache event fallback and CSV review passed");
  }
} finally {
  await browser?.close();
  await server.close();
}
