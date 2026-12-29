// Run from app with built pre-PWA, candidate and pinned rollback directories.
// A single synthetic origin keeps browser storage across each switch.
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { routeDeckRequest } from "../../deck-edge/index.mjs";

const [legacy, candidate, rollback] = process.argv.slice(2).map(dir => resolve(dir));
assert.ok(rollback, "Expected pre-PWA, candidate and rollback builds");
const origin = "https://cutover.invalid";
const browser = await chromium.launch();
const data = resolve("../data");
const raw = "/data/omnidex/browse.json";
const events = JSON.parse(readFileSync(resolve(data, "omnidex/browse.json"))).events.length;
function asset(root, path) {
  const file = resolve(root, "." + path);
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

async function fixture() {
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 375, height: 812 } });
  let client, files, owner;
  const requested = [];
  const errors = [];
  context.on("weberror", event => errors.push(event.error().message));
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const reply = json => route.fulfill({ json });
    if (path.endsWith("/v1/auth/session")) return reply({ user: owner ? { id: owner, displayName: owner } : null });
    if (path.endsWith("/v1/me/decks")) return reply({ decks: [] });
    if (path.endsWith("/v1/me/collection")) return reply({ userId: owner, entries: [], transactions: [] });
    if (path === "/cards/search") return reply({ data: [], total_cards: 0, has_more: false });
    if (url.origin !== origin) return route.abort();
    if (path.startsWith("/data/")) {
      if (path.startsWith(raw)) requested.push(path);
      const read = target => {
        const pathname = new URL(target.url ?? target).pathname;
        const file = files === legacy ? asset(data, pathname.slice(5)) : asset(files, pathname);
        return file ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
      };
      const res = files === legacy ? read(url) : await routeDeckRequest(new Request(url), read);
      return route.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()) });
    }
    const file = asset(client, route.request().isNavigationRequest() ? "/index.html" : path);
    return file ? route.fulfill({ path: file }) : route.abort();
  });
  const page = await context.newPage();
  async function open(build, source, path, user) {
    client = build;
    files = source;
    owner = user;
    await page.goto(origin + path, { waitUntil: "domcontentloaded" });
  }
  return { page, open, requested, close: async () => { await context.close(); assert.deepEqual(errors, []); } };
}

try {
  for (const [client, files, expected] of [
    [legacy, candidate, [raw]], [candidate, legacy, [raw + ".bin", raw]],
    [candidate, rollback, [raw + ".bin"]], [rollback, candidate, [raw + ".bin"]],
  ]) {
    const { page, open, requested, close } = await fixture();
    await open(client, files, "/events");
    await page.getByText(events.toLocaleString("en-US") + " events", { exact: true }).first().waitFor();
    assert.deepEqual([...new Set(requested)], expected);
    await close();
    console.log("Event cutover passed", client, files, events);
  }

  const { page, open, close } = await fixture();
  const button = name => page.getByRole("button", { name, exact: true }).first();
  // Simulate unowned keys left behind by a shared browser on main.
  await open(legacy, legacy, "/decks/new", "alice");
  await button("Rename").waitFor();
  await page.evaluate(() => {
    localStorage.setItem("fanofin.quick-buy.v1", JSON.stringify({ XigkNI4cqd: { name: "Abiding Figures", quantity: 1 } }));
    localStorage.setItem("fanofin:new-deck-draft:v1", JSON.stringify({
      sourceId: "old", title: "Legacy private deck", deckText: "1 Dungeon Guide", maybeboardText: "", format: "STANDARD",
    }));
  });
  for (const [build, owner, create, selected] of [
    [candidate, "alice", true, false], [rollback, "bob", false, false],
    [rollback, "alice", false, true], [candidate, "bob", false, false],
    [candidate, "alice", false, true],
  ]) {
    await open(build, build, "/decks/new", owner);
    await button("Rename").waitFor();
    await page.getByText(selected ? "Alice draft" : "Untitled deck", { exact: true }).first().waitFor();
    if (create) {
      await button("Rename").click();
      await page.getByRole("dialog").getByLabel("Deck name").fill("Alice draft");
      await button("Apply name").click();
      await page.getByText("Alice draft", { exact: true }).first().waitFor();
    }
    await open(build, build, "/collection", owner);
    await page.getByRole("tab", { name: "Quick Buy" }).click();
    const pick = page.locator("article:visible").filter({ hasText: "Abiding Figures" }).locator("button[aria-pressed]").first();
    await pick.waitFor();
    assert.equal(await pick.getAttribute("aria-pressed"), String(selected));
    if (create) {
      await pick.click();
      await button("Clear selection").waitFor();
    }
  }
  await close();
  console.log("Rollback preserved Alice's private draft and Quick Buy choices without exposing them to Bob");
} finally {
  await browser.close();
}
