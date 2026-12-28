// Run via node benchmarks/check-offline.mjs dist --mobile.
// Device descriptors simulate mobile browsers, not installed standalone apps.
import assert from "node:assert/strict";
import { devices } from "playwright";

export async function checkMobile(browser, profile, origin, count, disconnect, stageRelease) {
  const context = await browser.newContext(devices[profile]);
  context.setDefaultTimeout(20000);
  await context.route(url => url.origin !== origin, route => route.abort());
  async function network(connected) {
    disconnect(!connected);
    if (browser.browserType().name() === "chromium") await context.setOffline(!connected);
  }
  async function open(path) {
    const page = await context.newPage();
    await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    return page;
  }
  async function until(page, test, arg) {
    const deadline = Date.now() + 30000;
    while (!await page.evaluate(test, arg)) {
      assert.ok(Date.now() < deadline, "Timed out waiting for " + test);
      await page.waitForTimeout(150);
    }
  }
  const catalog = async page => {
    await page.waitForFunction(total => [...document.querySelectorAll('[role="status"]')].some(el =>
      parseInt(el.textContent.replaceAll(",", "")) >= total), count);
  };
  const label = profile + " / " + browser.version();
  const first = await open("/cards/");
  assert.equal(await first.locator('link[rel="manifest"]').count(), 1);
  assert.equal(await first.locator('link[rel="apple-touch-icon"]').getAttribute("href"), "/apple-touch-icon.png");
  await first.waitForFunction(() => !!navigator.serviceWorker.controller);
  await catalog(first);
  await first.close();
  await network(false);
  const home = await open("/?offline");
  await home.getByRole("link", { name: "Browse cards", exact: true }).first().click();
  await catalog(home);
  console.log(label, "offline start and full catalog passed");

  const key = await home.evaluate(async () =>
    (await caches.keys()).find(name => /^fanofin-shell-[a-f0-9]{20}$/.test(name)));
  assert.ok(key);
  const size = await home.evaluate(async name => (await (await caches.open(name)).keys()).length, key);
  assert.ok(await home.evaluate(name => caches.delete(name), key));
  await home.close();
  const recovery = await open("/?evicted");

  await recovery.getByRole("heading", { name: "Offline files unavailable" }).waitFor();
  await network(true);
  await recovery.getByRole("button", { name: "Reload page" }).click();
  await recovery.getByRole("heading", { name: "Offline files unavailable" }).waitFor({ state: "hidden" });
  await until(recovery, async ([name, expected]) => (await (await caches.open(name)).keys()).length === expected, [key, size]);
  await recovery.close();
  await network(false);
  const restored = await open("/cards/?repaired");
  await catalog(restored);
  console.log(label, "shell eviction, repair and offline restart passed");
  await network(true);
  stageRelease();
  await restored.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await until(restored, async () => (await navigator.serviceWorker.ready).waiting?.state === "installed");
  assert.ok(await restored.evaluate(name => caches.has(name), key));
  await restored.close();
  const next = await open("/cards/");
  await catalog(next);
  await until(next, async name => !await caches.has(name), key);

  await next.close();
  await network(false);
  const updated = await open("/?updated");
  await updated.getByRole("link", { name: "Browse cards", exact: true }).first().waitFor();
  assert.ok(await updated.locator("html[data-release-b]").count());
  const active = "fanofin-shell-0123456789abcdef0123";
  assert.ok(await updated.evaluate(name => caches.delete(name), active));
  await updated.close();
  const evicted = await open("/?updated-eviction");
  await evicted.getByRole("heading", { name: "Offline files unavailable" }).waitFor();
  console.log(label, "waiting, activation and offline relaunch passed");
  await context.close();
}
