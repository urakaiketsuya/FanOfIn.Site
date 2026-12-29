import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash, X509Certificate } from "node:crypto";
import { get } from "node:https";
import { join } from "node:path";
import { chromium, devices, webkit } from "playwright";

const [host, folder] = process.argv.slice(2);
const origin = "https://" + host + ":4443";
const ca = await readFile(join(folder, "stage.crt"));
const code = (await readFile(join(folder, "pairing.txt"), "utf8")).trim();
const leaf = new X509Certificate(await readFile(join(folder, "server.crt")));
const pin = createHash("sha256").update(leaf.publicKey.export({ type: "spki", format: "der" })).digest("base64");
const count = JSON.parse(await readFile("data/card-catalog.json", "utf8")).cards.length;

// Verify the temporary chain and IP without installing a system trust anchor.
for (const path of ["/sw.js", "/catalog/cards-v2.bin", "/_stage", "/api/v1/auth/dev"]) {
  const status = await new Promise((resolve, reject) => {
    get(origin + path, { ca }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on("error", reject);
  });
  assert.equal(status, 403, path);
}

for (const [engine, device] of [[chromium, "Pixel 7"], [webkit, "iPhone 13"]]) {
  const browser = await engine.launch(engine === chromium ? { args: ["--ignore-certificate-errors-spki-list=" + pin] } : {});
  try {
    // Playwright contexts don't inherit the Node client's temporary CA.
    const ctx = await browser.newContext({ ...devices[device], ignoreHTTPSErrors: engine === webkit });
    await ctx.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await ctx.newPage();
    const errors = [];
    let disconnected = false;
    page.on("pageerror", error => {
      if (!disconnected) errors.push(error.message);
    });
    page.on("console", msg => { if (msg.text().includes("Offline catalog unavailable")) console.log(msg.text()); });
    const viewport = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal((await page.goto(origin)).status(), 401);
    await viewport();
    const input = page.getByLabel("Pairing code");
    const button = page.getByRole("button", { name: "Open preview" });
    for (const control of [input, button]) assert.ok((await control.boundingBox()).height >= 48);
    await input.fill(code);
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), button.press("Enter")]);
    assert.equal(await page.evaluate(async () => (await fetch("/api/v1/auth/dev", { method: "POST" })).status), 405);
    assert.equal(await page.evaluate(async () => (await fetch("/_stage")).status), 403);
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await page.goto(origin + "/cards/", { waitUntil: "domcontentloaded" });
    const ready = () => page.waitForFunction(expected => [...document.querySelectorAll('[role="status"]')]
      .some(el => parseInt(el.textContent.replaceAll(",", "")) >= expected), count);
    await ready();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await viewport();
    assert.deepEqual(errors, []);
    disconnected = true;
    await ctx.addCookies([{ name: "__Host-stage-disconnect", value: "1", url: origin + "/", secure: true }]);
    if (engine === chromium) await ctx.setOffline(true);
    await page.goto(origin + "/cards/?offline", { waitUntil: "domcontentloaded" });
    await page.locator("html[data-offline-shell]").waitFor();
    await ready();
    await viewport();
    console.log(device, "emulation passed pairing, guest isolation and offline reload with", count, "cards");
  } finally {
    await browser.close();
  }
}
