import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:4193";
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const api = context.request;
  const health = await api.get(origin + "/api/health");
  assert.equal((await health.json()).schema.ready, true);
  const dev = origin + "/api/v1/auth/dev";
  assert.equal((await api.post(dev, { headers: { Origin: "https://foreign.invalid" } })).status(), 403);
  assert.equal((await api.post(dev)).status(), 403);
  const page = await context.newPage();
  const unexpected = new Set();
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    if (url.hostname.endsWith("fanofin.site") || url.hostname.includes("google-analytics")) unexpected.add(url.origin);
    return route.abort();
  });
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 812 });
    const response = await page.goto(origin + "/_stage");
    assert.match(response.headers()["x-robots-tag"], /noindex/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.ok((await page.getByRole("button").boundingBox()).height >= 48);
  }
  const session = page.waitForResponse(origin + "/api/v1/auth/session");
  await page.getByRole("button").press("Enter");
  await page.waitForURL(origin + "/");
  assert.ok((await (await session).json()).user);
  const decks = origin + "/api/v1/me/decks";
  const saved = await api.post(decks, { headers: { Origin: origin }, data: {
    source: { provider: "manual", externalDeckId: crypto.randomUUID(), label: "Staging" }, title: "Staging smoke", format: "STANDARD",
    decklist: { main: [{ card: "Abiding Figures", quantity: 1 }], material: [], sideboard: [] },
  } });
  assert.ok(saved.ok(), await saved.text());
  const { id } = await saved.json();
  assert.ok((await (await api.get(decks)).json()).decks.some(deck => deck.id === id));
  assert.ok((await api.delete(decks + "/" + id, { headers: { Origin: origin } })).ok());
  await page.goto(origin + "/cards/");
  await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector(".catalog-card-grid article a"));
  await context.setOffline(true);
  assert.ok((await page.reload()).fromServiceWorker());
  await page.locator(".catalog-card-grid article a").first().waitFor();
  assert.deepEqual([...unexpected], []);
  console.log("Staging isolation, local deck round trip and offline catalog passed.");
} finally {
  await browser.close();
}
