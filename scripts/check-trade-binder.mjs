// Start the app on http://localhost:5173, then run node --import tsx scripts/check-trade-binder.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import worker from '../account-worker/src/index.ts';
import { createSessionForUser } from '../account-worker/src/auth.ts';

const origin = 'http://localhost:5173';
const endpoint = 'http://localhost:8788';
const cards = JSON.parse(readFileSync(new URL('../data/card-catalog.json', import.meta.url), 'utf8')).cards;
const button = (page, name) => page.getByRole('button', { name });
const tab = (page, name) => page.getByRole('tab', { name });
const see = (page, text) => page.getByText(text, { exact: false }).first().waitFor();

async function openBinder(browser, env, id, index, width) {
  const db = env.ACCOUNT_DB;
  const card = cards[index];
  await db.prepare(`INSERT INTO users(id,google_subject,email,display_name,created_at,updated_at,
    profile_slug,profile_discoverable,display_name_reviewed) VALUES(?,?,?,?,'now','now',?,1,1)`)
    .bind(id, id, id + '@example.test', id, id).run();
  await db.prepare(`INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at)
    VALUES(?,?,?,3,0,'now')`).bind(id, card.uuid, card.name).run();

  // Use the worker's session and route handlers. Keep the test cookie inside this context.
  const { cookie } = await createSessionForUser(env, id);
  const call = (path, method = 'GET', body) => worker.fetch(new Request(endpoint + '/v1/' + path, {
    method,
    headers: { Origin: origin, Cookie: cookie.split(';')[0], 'Content-Type': 'application/json' },
    ...(body == null ? {} : { body: JSON.stringify(body) }),
  }), env);
  for (const [kind, entry] of [['available', card], ['wanted', cards[1 - index]]]) {
    const result = await call('me/binder/items', 'POST', {
      cardUuid: entry.uuid, cardName: entry.name, quantity: 3, kind, finish: 'unspecified',
    });
    assert.equal(result.status, 201, await result.text());
  }

  const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
  await page.route(endpoint + '/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice('/v1/'.length);
    const response = await call(path, request.method(), request.postDataJSON());
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  await page.goto(origin + '/looking-for', { timeout: 60000 });
  await tab(page, 'My binder').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  const edit = button(page, /Edit listing.*available/);
  await edit.press('Enter');
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.ok(await edit.evaluate(element => document.activeElement === element));
  return { page, call };
}

async function trades(page) {
  await page.reload({ timeout: 60000 });
  await tab(page, 'Trades').click();
}

async function journey(browser, env) {
  const alice = await openBinder(browser, env, 'alice', 0, 360);
  const bruno = await openBinder(browser, env, 'bruno', 1, 1280);
  const a = alice.page;
  const b = bruno.page;
  assert.equal((await bruno.call('binders/alice')).status, 404);
  assert.deepEqual((await (await bruno.call('me/binder/matches')).json()).binders, []);
  for (const page of [a, b]) {
    await button(page, 'Visibility · Private').click();
    await page.getByRole('checkbox', { name: 'Publish my binder' }).check();
    await button(page, 'Publish binder').click();
    await button(page, 'Visibility · Public').waitFor();
  }

  await tab(a, 'Matches').click();
  await button(a, 'Build offer').click();
  const amounts = a.getByRole('dialog').getByRole('spinbutton');
  await amounts.first().waitFor();
  assert.equal(await amounts.count(), 2);
  for (const input of await amounts.all()) await input.fill('1');
  await button(a, 'Send offer').click();
  await see(a, 'Waiting for a response');
  await a.waitForFunction(() => document.activeElement.id === 'trading-tab-offers');
  assert.equal(await button(a, 'Accept').count(), 0);
  await trades(b);
  await button(b, 'Counter').click();
  await b.getByRole('dialog').getByLabel('Message').fill('One each');
  await button(b, 'Send counteroffer').click();
  await see(b, 'Waiting for a response');
  await trades(a);
  await button(a, 'Accept').click();
  await button(a, 'Mark my cards sent').waitFor();

  await tab(a, 'My binder').click();
  assert.deepEqual(await a.locator('article dl dd').allTextContents(), ['3', '3', '1', '2']);
  assert.ok(await button(a, /Remove .*available/).isDisabled());
  const input = a.getByRole('spinbutton', { name: /Listed quantity/ });
  await input.fill('4');
  await input.press('Enter'); // Intentionally triggers the worker's 400 validation response.
  await button(a, 'Retry save').waitFor();
  assert.equal(await input.inputValue(), '4');
  await input.fill('3');

  await tab(a, 'Trades').click();
  await button(a, 'Mark my cards sent').click();
  await see(a, 'Waiting for the other trader');
  await trades(b);
  await button(b, 'Mark my cards sent').click();
  await button(b, 'Confirm received').click();
  await trades(a);
  await button(a, 'Confirm received').click();
  await see(a, 'completed');
  for (const { call } of [alice, bruno]) {
    const inventory = await (await call('me/collection')).json();
    assert.deepEqual(inventory.entries.map(entry => entry.ownedQuantity).sort(), [1, 2]);
    const { items } = await (await call('me/binder')).json();
    assert.equal(items.find(item => item.kind === 'available').reservedQuantity, 0);
  }
}

const directory = mkdtempSync(join(tmpdir(), 'trade-binder-'));
let runtime, browser;
try {
  execFileSync(process.execPath, ['../node_modules/wrangler/bin/wrangler.js', 'd1', 'migrations', 'apply',
    'fanofin-accounts-dev', '--local', '--persist-to', directory], {
    cwd: new URL('../account-worker/', import.meta.url),
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_LOG_PATH: join(directory, 'wrangler.log') },
    stdio: 'pipe',
  });
  runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true, script: 'export default { fetch() { return new Response("test"); } }',
    compatibilityDate: '2026-08-24', d1Databases: { ACCOUNT_DB: 'replace-with-development-d1-id' },
    resourcePersistencePath: join(directory, 'v3'),
  }));
  browser = await chromium.launch();
  await journey(browser, {
    ACCOUNT_DB: await runtime.getD1Database('ACCOUNT_DB'), ALLOWED_ORIGINS: origin,
    WRITE_RATE_LIMITER: { limit: async () => ({ success: true }) },
  });
  console.log('Two-account binder acceptance passed.');
} finally {
  await browser?.close();
  await runtime?.dispose();
  rmSync(directory, { recursive: true, force: true });
}
