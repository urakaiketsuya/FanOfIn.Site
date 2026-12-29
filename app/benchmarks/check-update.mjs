// Called by check-offline.mjs against two releases on the same local origin.
import assert from "node:assert/strict";

export async function checkUpdate(browser, origin, width, stageRelease) {
  const context = await browser.newContext({ viewport: { width, height: 820 }, isMobile: width === 375, hasTouch: width === 375 });
  let owner = "a";
  const writes = [];
  let offline = false;
  await context.route("**/*", route => {
    // Routed worker fetches can bypass browser network emulation.
    if (offline) return route.abort();
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === origin) return route.continue();
    const reply = json => route.fulfill({ json });
    if (url.pathname.endsWith("/v1/auth/session")) return reply({ user: owner && { id: owner, displayName: "Player " + owner } });
    if (url.pathname.endsWith("/v1/auth/logout")) {
      owner = null;
      return reply({ success: true });
    }
    if (url.pathname.endsWith("/v1/me/auth/identities")) return reply({ identities: [] });
    if (url.pathname.endsWith("/v1/me/collection")) {
      if (request.method() !== "GET") writes.push(request.postDataJSON());
      return reply({ userId: owner, entries: [], transactions: [] });
    }
    if (url.pathname === "/cards/search") return reply({ data: [], total_cards: 0, has_more: false });
    return route.abort();
  });
  const cards = await context.newPage();
  const account = await context.newPage();
  for (const page of [cards, account]) {
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => console.error(e.message));
  }
  await cards.goto(origin + "/cards/");
  await cards.waitForFunction(() => !!navigator.serviceWorker.controller);
  await account.goto(origin + "/account");
  const signOut = account.getByRole("button", { name: "Sign out", exact: true });
  await signOut.waitFor();
  const toggle = cards.getByRole("button", { name: "Collection", exact: true });
  const add = cards.locator('.catalog-card-grid button[aria-label^="Add one"]').first();
  const draft = cards.locator(".catalog-card-grid article").filter({ hasText: "· Draft" }).first();
  await toggle.click();
  await add.click();
  await draft.waitFor();
  const original = await cards.evaluate(() => localStorage.getItem("collection-save:a"));
  assert.ok(original);
  const oldCache = await cards.evaluate(async () => {
    await caches.open("fanofin-shell-unrelated");
    window.firstDocument = true;
    return (await caches.keys()).find(key => /^fanofin-shell-[0-9a-f]{20}$/.test(key));
  });
  assert.ok(oldCache);
  stageRelease();
  await cards.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await cards.evaluate(async () => { window.registration = await navigator.serviceWorker.getRegistration(); });
  await cards.waitForFunction(() => window.registration.waiting?.state === "installed");
  assert.ok(await draft.isVisible());
  assert.ok(await cards.evaluate(() => window.firstDocument));
  await signOut.click();
  await cards.waitForFunction(() => document.querySelector(".catalog-card-grid") &&
    !document.querySelector('.catalog-card-grid button[aria-label^="Add one"]'));
  await toggle.click();
  await cards.getByText("Sign in to track your collection").waitFor();
  // A cookie change outside this tab is detected when it returns to the foreground.
  owner = "b";
  await cards.evaluate(() => window.dispatchEvent(new Event("focus")));
  await cards.waitForFunction(() => !document.body.textContent.includes("Sign in to track your collection"));
  await toggle.click();
  await add.waitFor();
  assert.equal(await draft.count(), 0);
  assert.equal(await cards.evaluate(() => localStorage.getItem("collection-save:b")), null);
  assert.equal(await cards.evaluate(() => localStorage.getItem("collection-save:a")), original);
  await account.close();
  assert.equal(await cards.evaluate(() => window.registration.waiting?.state), "installed");
  assert.ok(await cards.evaluate(key => caches.has(key), oldCache));
  await cards.close();

  owner = "a";
  const next = await context.newPage();
  await next.goto(origin + "/cards/");
  await next.waitForFunction(async key => !await caches.has(key), oldCache);
  assert.ok(await next.evaluate(() => caches.has("fanofin-shell-unrelated")));
  await next.getByRole("button", { name: "Collection", exact: true }).click();
  await next.locator(".catalog-card-grid article").filter({ hasText: "· Draft" }).first().waitFor();
  assert.deepEqual(writes, []);
  await next.getByRole("button", { name: /^Save( quantities)?$/ }).first().click();
  await next.getByText("No unsaved changes", { exact: true }).waitFor();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].expectedUserId, "a");

  const count = await next.evaluate(async () => {
    const name = (await caches.keys()).find(key => /^fanofin-shell-[0-9a-f]{20}$/.test(key));
    const cache = await caches.open(name);
    const requests = await cache.keys();
    await cache.delete(requests[0]);
    return requests.length;
  });
  offline = true;
  await context.setOffline(true);
  await next.reload();
  await next.getByRole("heading", { name: "Offline files unavailable" }).waitFor();
  const reload = next.getByRole("button", { name: "Reload page" });
  assert.ok((await reload.boundingBox()).height >= 48);
  assert.equal(await next.evaluate(() => document.documentElement.scrollWidth), width);
  offline = false;
  await context.setOffline(false);
  await reload.press("Enter");
  await next.waitForFunction(async expected => {
    const name = (await caches.keys()).find(key => /^fanofin-shell-[0-9a-f]{20}$/.test(key));
    return (await (await caches.open(name)).keys()).length === expected;
  }, count);
  offline = true;
  await context.setOffline(true);
  await next.reload();
  await next.getByLabel("Search cards and filters", { exact: true }).waitFor();
  await context.close();
  console.log(width, "Waiting update, draft isolation, sign-out, explicit save and cache recovery passed");
}
