// Run from app after vite build: node benchmarks/check-accessibility.mjs
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { preview } from "vite";

const server = await preview({ configFile: false, preview: { host: "127.0.0.1", port: 0 } });
const origin = new URL(server.resolvedUrls.local[0]).origin;

async function targets(links) {
  await links.first().waitFor();
  const small = await links.evaluateAll(items => items.flatMap(link => {
    const { width, height } = link.getBoundingClientRect();
    return width < 48 || height < 48 ? [[link.textContent, width, height]] : [];
  }));
  assert.deepEqual(small, []);
}

async function notifications(page) {
  const group = page.getByRole("group", { name: "Notifications", exact: true });
  await group.waitFor({ state: "attached" });
  for (const role of ["status", "alert"]) {
    assert.equal(await group.locator(`[role="${role}"][aria-atomic="true"]`).count(), 1);
  }
}

async function panels(page, selected) {
  const tabs = page.getByRole("tablist", { name: "Metagame view" }).getByRole("tab");
  await tabs.nth(selected).and(page.locator('[aria-selected="true"]')).waitFor();
  assert.equal(await tabs.count(), 2);
  for (const [index, tab] of (await tabs.all()).entries()) {
    const id = await tab.getAttribute("aria-controls");
    const panel = page.locator(`[role="tabpanel"][id="${id}"]`);
    assert.equal(await panel.count(), 1);
    assert.equal(await panel.getAttribute("aria-labelledby"), await tab.getAttribute("id"));
    assert.equal(await panel.isVisible(), index === selected);
  }
}

async function check(engine, width) {
  const browser = await engine.launch();
  const mobile = width < 600;
  try {
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 780 : 900 }, hasTouch: mobile, isMobile: mobile,
      reducedMotion: "reduce", serviceWorkers: "block",
    });
    const open = path => page.goto(origin + path, { waitUntil: "domcontentloaded" });
    const fits = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.pathname === "/cards/search") return route.fulfill({ json: { data: [], has_more: false, total_cards: 0 } });
      if (url.pathname.endsWith("/v1/auth/session")) return route.fulfill({ json: { user: null } });
      return route.abort();
    });

    // Hold the first report request before IndexedDB has any cached data.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(/\/deck-card-index\.json/, async route => {
      await gate;
      await route.abort();
    }, { times: 1 });
    await open("/metagame");
    const changes = page.getByRole("tab", { name: "Changes", exact: true });
    const prep = page.getByRole("tab", { name: "Tournament prep", exact: true });
    try {
      await page.getByText("Loading deck cards…", { exact: true }).waitFor();
      await panels(page, 0);
      await changes.press("ArrowRight");
      await panels(page, 1);
      await prep.press("Home");
      await panels(page, 0);
    } finally { release(); }
    const retry = page.getByRole("button", { name: "Retry deck cards" });
    await retry.waitFor();
    await panels(page, 0);
    await retry.press("Enter");
    await page.getByText(/^Data through /).first().waitFor({ timeout: 60000 });
    await panels(page, 0);
    await fits();

    if (mobile) {
      const toggle = page.locator('[aria-controls="mobile-nav"]');
      for (const inside of [false, true]) {
        await toggle.press("Enter");
        const nav = page.getByRole("navigation", { name: "Mobile navigation" });
        await nav.waitFor();
        if (inside) await nav.getByRole("button").first().focus();
        await page.keyboard.press("Escape");
        await nav.waitFor({ state: "hidden" });
        assert.equal(await toggle.getAttribute("aria-expanded"), "false");
        assert.ok(await toggle.evaluate(el => el === document.activeElement));
      }
    }

    await open("/cards/abiding-figures");
    await targets(page.locator('main a[href^="/artists/"]'));
    await targets(page.locator('main a[href^="/cards?element="]'));
    await targets(page.locator('footer a[href^="/cards/"]'));
    await notifications(page);
    await fits();

    await open("/decks/new");
    await page.getByRole("button", { name: "Rename", exact: true }).press("Enter");
    await page.getByRole("dialog").waitFor();
    await notifications(page);
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await notifications(page);

    await open("/events");
    const events = page.locator('article[data-component="EventRow"] a[href^="/events/"]:visible');
    await events.first().waitFor();
    // Keep the short-title case even when the live schedule changes.
    await events.first().evaluate(link => { link.textContent = "A"; });
    await targets(events);
    await fits();
    console.log(engine.name(), width, "navigation, notifications, touch targets and Metagame panels passed");
  } finally { await browser.close(); }
}

try {
  await check(chromium, 360);
  await check(chromium, 1366);
  await check(webkit, 390);
} finally { await server.close(); }
