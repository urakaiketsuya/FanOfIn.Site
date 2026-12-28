// From app after vite build: node benchmarks/check-draft-isolation.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
const origin = new URL(server.resolvedUrls.local[0]).origin;
let browser;
try {
  browser = await chromium.launch();
  for (const width of [375, 1366]) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, serviceWorkers: "block" });
    let owner = "alice", failed = true;
    const errors = [];
    context.on("weberror", event => errors.push(event.error().message));
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      const reply = json => route.fulfill({ json });
      // Production uses /api/v1 while local account builds use /v1.
      switch (url.pathname.replace(/^\/api(?=\/v1\/)/, "")) {
        case "/v1/auth/session": return failed ? route.abort() : reply({ user: owner && { id: owner, displayName: owner } });
        case "/v1/me/collection": return reply({ userId: owner, entries: [], transactions: [] });
        case "/v1/me/decks": return reply({ decks: [] });
        case "/cards/search": return reply({ data: [], total_cards: 0, has_more: false });
        default: return route.abort();
      }
    });
    const page = await context.newPage();
    const open = path => page.goto(origin + path, { waitUntil: "domcontentloaded" });
    const button = name => page.getByRole("button", { name, exact: true });
    async function layout() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    async function touchTarget(control) {
      if (width > 390) return;
      const box = await control.boundingBox();
      assert.ok(box && box.width >= 48 && box.height >= 48, JSON.stringify(box));
    }
    await open("/decks/new");
    await page.getByText(/Could not check your account/).first().waitFor();
    assert.equal(await button("Rename").count(), 0);
    await layout();
    failed = false;
    await touchTarget(button("Retry"));
    await button("Retry").press("Enter");
    for (const [id, title, selected] of [
      ["alice", "Alice draft", false], ["bruno", "Bruno draft", false],
      [null, "Guest draft", false], ["alice", "Alice draft", true],
    ]) {
      owner = id;
      if (id !== "alice" || selected) await open("/decks/new");
      await button("Rename").waitFor();
      await touchTarget(button("Rename"));
      await page.getByText(selected ? title : "Untitled deck", { exact: true }).first().waitFor();
      if (!selected) {
        await button("Rename").press("Enter");
        await page.getByRole("dialog").getByLabel("Deck name").fill(title);
        await button("Apply name").click();
        await page.getByText(title, { exact: true }).first().waitFor();
      }
      await layout();
      await open("/collection");
      await page.getByRole("tab", { name: "Quick Buy" }).click();
      const pick = page.locator("article:visible").filter({ hasText: "Abiding Figures" }).locator("button[aria-pressed]").first();
      await pick.waitFor();
      await touchTarget(pick);
      assert.equal(await pick.getAttribute("aria-pressed"), String(selected));
      if (owner === "alice" && !selected) {
        await pick.click();
        await page.getByRole("button", { name: "Clear selection" }).waitFor();
      }
      await layout();
    }
    // Signal a switch while both views are mounted in separate tabs.
    const editor = await context.newPage();
    await editor.goto(origin + "/decks/new", { waitUntil: "domcontentloaded" });
    await editor.getByText("Alice draft", { exact: true }).first().waitFor();
    const signal = await context.newPage();
    await signal.goto(origin + "/robots.txt");
    owner = "bruno";
    await signal.evaluate(() => localStorage.setItem("fanofin:session-change", crypto.randomUUID()));
    await editor.getByText("Bruno draft", { exact: true }).first().waitFor();
    await page.getByRole("tab", { name: "Quick Buy" }).click();
    await page.locator('article:visible').filter({ hasText: "Abiding Figures" })
      .locator('button[aria-pressed="false"]').first().waitFor();
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "New Deck and Quick Buy isolation, session failure and recovery passed");
  }
} finally {
  await browser?.close();
  await server.close();
}
