// From app: node benchmarks/catalog-collection.mjs dist [second-build]
// Disposable browser contexts only. All account, API and image traffic stays local.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const builds = process.argv.slice(2);
if (!builds.length) builds.push("dist");
const { cards } = JSON.parse(readFileSync("../data/card-catalog.json", "utf8"));
const entries = cards.filter(c => c.editions.length).map(({ uuid, name, editions: [printing] }, i) => ({
  cardUuid: uuid, cardName: name, editionUuid: printing.uuid, setPrefix: printing.set.prefix,
  collectorNumber: printing.collector_number, ownedQuantity: 1 + i % 4, proxyQuantity: 0, updatedAt: "2026-01-01",
}));
const directory = resolve("public/images/spoilers");
const art = readdirSync(directory).filter(file => file.endsWith(".webp")).sort();
const origin = "https://catalog.test";
async function sample(browser, build, width) {
  const mobile = width < 640;
  const page = await browser.newPage({ viewport: { width, height: 820 }, isMobile: mobile,
    hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1, serviceWorkers: "block" });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: mobile ? 4 : 1 });
  let requests = 0, bytes = 0;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.context().route("**/*", route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (route.request().method() !== "GET") return route.abort();
    if (path === "/v1/auth/session") return route.fulfill({ json: { user: { id: "fixture", displayName: "Fixture" } } });
    if (path === "/v1/me/collection") return route.fulfill({ json: { entries, transactions: [] } });
    if (path === "/cards/search") return route.fulfill({ json: { data: [], total_cards: 0, has_more: false } });
    if (path.startsWith("/cards/images/") || path.startsWith("/images/spoilers/")) {
      // Use stable local WebPs in place of remote images. Measure requested file
      // sizes, not network transfer. Keep the original URLs distinct for decoding.
      let hash = 0;
      for (const char of path) hash = (31 * hash + char.charCodeAt(0)) >>> 0;
      const file = resolve(directory, art[hash % art.length]);
      requests++;
      bytes += statSync(file).size;
      return route.fulfill({ path: file, contentType: "image/webp" });
    }
    if (url.origin !== origin) return route.abort();
    const file = resolve(build, "." + (path === "/cards" ? "/index.html" : path));
    return statSync(file, { throwIfNoEntry: false })?.isFile() ? route.fulfill({ path: file }) : route.abort();
  });
  await page.addInitScript(() => {
    window.tasks = [];
    new PerformanceObserver(list => {
      for (const t of list.getEntries()) window.tasks.push([t.startTime, t.duration]);
    }).observe({ type: "longtask", buffered: true });
    document.addEventListener("click", () => { window.clicked = performance.now(); }, true);
  });
  await page.goto(origin + "/cards", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Collection", exact: true }).click();
  await page.waitForFunction(count => Array.from(document.querySelectorAll('[role="status"]')).some(el =>
    parseInt(el.textContent.replaceAll(",", "")) >= count) && document.querySelector('.catalog-card-grid button[aria-label^="Add one"]'), cards.length);
  const ready = await page.evaluate(() => performance.now());
  const item = page.locator(".catalog-card-grid article").first();
  await item.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => {
    const visible = [...document.querySelectorAll(".catalog-card-grid article a[aria-label^=Open]")].filter(el => {
      const box = el.getBoundingClientRect();
      return box.top < innerHeight && box.bottom > 0;
    });
    return visible.length && visible.every(link => {
      const img = link.querySelector("img");
      return img?.complete && img.naturalWidth > 0;
    });
  });
  const painted = await page.evaluate(() => performance.now());
  await page.waitForTimeout(500);
  const initial = { requests, bytes };
  const add = page.locator('.catalog-card-grid button[aria-label^="Add one"]').first();
  const bounds = await add.boundingBox();
  assert.ok(bounds.height >= 48 && bounds.width >= 48);
  const original = await item.innerText();
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector(".catalog-card-grid article")?.textContent.includes("· Draft")) return;
      observer.disconnect();
      requestAnimationFrame(() => requestAnimationFrame(() => { window.editMs = performance.now() - window.clicked; }));
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  await add.click();
  await page.locator(".catalog-card-grid article").filter({ hasText: "· Draft" }).first().waitFor();
  await page.waitForFunction(() => window.editMs);
  const edit = await page.evaluate(() => window.editMs);
  await page.waitForTimeout(300);
  const timings = await page.evaluate(() => {
    const blocking = tasks => Math.round(tasks.reduce((total, [, ms]) => total + ms - 50, 0));
    return { blocking: blocking(window.tasks.filter(([start]) => start < window.clicked)),
      editBlocking: blocking(window.tasks.filter(([start]) => start >= window.clicked)), width: document.documentElement.scrollWidth };
  });
  assert.equal(timings.width, width);
  await page.getByRole("button", { name: "Undo", exact: true }).press("Enter");
  await item.getByText("· Draft").waitFor({ state: "hidden" });
  assert.equal(await item.innerText(), original);
  const manage = item.getByRole("button", { name: "Manage copies" });
  await manage.press("Enter");
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.ok(await manage.evaluate(button => document.activeElement === button));
  const last = page.locator(".catalog-card-grid article").last();
  await last.scrollIntoViewIfNeeded();
  await last.locator("img").first().evaluate(img => img.decode());
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ build, entries: entries.length, ready: Math.round(ready), painted: Math.round(painted),
    ...initial, edit: Math.round(edit), ...timings }));
  await page.close();
}

const browser = await chromium.launch();
try {
  for (const width of (process.env.WIDTHS ?? "375,1366").split(",").map(Number)) {
    for (let run = 0; run < Number(process.env.RUNS ?? 3); run++) {
      for (const build of run % 2 ? [...builds].reverse() : builds) await sample(browser, build, width);
    }
  }
} finally {
  await browser.close();
}
