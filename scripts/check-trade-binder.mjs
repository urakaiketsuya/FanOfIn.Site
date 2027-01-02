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
  let loseDraft = !process.argv.includes('--wishlist');
  let loseImport = process.argv.includes('--wishlist');
  let loseExchange = process.argv.includes('--coordination') && id === 'bruno';
  let loseMerge = process.argv.includes('--shortcuts');
  await page.route(endpoint + '/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.slice('/v1/'.length) + url.search;
    const response = await call(path, request.method(), request.postDataJSON());
    if (loseExchange && path.endsWith('/in-person') && response.ok) {
      loseExchange = false;
      await route.abort('connectionclosed');
      return;
    }
    if (loseImport && path === 'me/binder/deck-wants' && response.ok) {
      loseImport = false;
      await route.abort('connectionclosed');
      return;
    }
    if (loseDraft && path === 'me/event-binders/2027-03' && request.method() === 'PUT' && response.ok) {
      loseDraft = false;
      await route.abort('connectionclosed');
      return;
    }
    if (loseMerge && path === 'me/binder/merge' && response.ok) {
      loseMerge = false;
      await route.abort('failed');
      return;
    }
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

async function eventJourney({ page, call }) {
  const sheet = page.getByRole('dialog');
  const choose = button(sheet, /Ascent Chicago/);
  const review = button(sheet, 'Review quantities');
  const quantity = sheet.getByRole('spinbutton', { name: /Event quantity for/ });
  const read = async () => (await (await call('me/event-binders/2027-03')).json()).binder;
  async function checkLayout() {
    assert.equal(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth), true);
    const small = await sheet.locator('button:visible, input:visible').evaluateAll(controls =>
      controls.filter(el => el.offsetHeight < 48 || el.offsetWidth < 48).map(el => el.outerHTML.slice(0, 120)));
    assert.deepEqual(small, []);
  }

  await button(page, 'Create event binder').press('Enter');
  await choose.click();
  await review.waitFor();
  assert.ok(await review.isDisabled());
  assert.equal(await sheet.locator('[aria-pressed=true]').count(), 0);
  await checkLayout();
  await sheet.getByLabel('Search listings').fill('no matching listing xyz');
  await see(sheet, 'No matching listings');
  await sheet.getByLabel('Search listings').fill('');
  await button(sheet, /Select .*available/).press('Enter');
  await review.click();
  await checkLayout();
  assert.equal(await quantity.count(), 1);
  await quantity.fill('4');
  assert.ok(await button(sheet, 'Preview').isDisabled());
  await quantity.fill('2');
  await sheet.getByLabel('Binder title').fill('Chicago trades');
  await button(sheet, 'Preview').click();
  await see(sheet, 'Publishing reveals');
  await checkLayout();
  assert.equal(await sheet.locator('article').count(), 1);
  const previewName = await sheet.locator('article a span.font-medium').innerText();
  assert.equal(await sheet.getByRole('link', { name: previewName + ' Open card details in a new tab', exact: true }).count(), 1);
  await see(sheet, '2 available');
  await button(sheet, 'Back').click();
  const dropped = page.waitForEvent('requestfailed', request =>
    request.method() === 'PUT' && request.url().endsWith('/me/event-binders/2027-03'));
  await button(sheet, 'Save privately').click();
  await dropped;
  await sheet.getByRole('alert').filter({ hasText: 'Failed to fetch' }).waitFor();
  const committed = await read();
  assert.ok(committed?.id);
  assert.equal(await quantity.inputValue(), '2');
  assert.equal(await sheet.getByLabel('Binder title').inputValue(), 'Chicago trades');
  await button(sheet, 'Save privately').click();
  await sheet.waitFor({ state: 'hidden' });
  const draft = await read();
  assert.equal(draft.id, committed.id);
  assert.equal(draft.visibility, 'private');
  assert.equal(draft.title, 'Chicago trades');
  assert.equal(draft.entries.length, 1);

  await button(page, 'Event binders').click();
  await choose.click();
  await button(sheet, /Select .*wanted/).click();
  await review.click();
  assert.equal(await quantity.first().inputValue(), '2');
  await sheet.getByLabel('Binder title').fill('Sh1t');
  await button(sheet, 'Preview').click();
  await button(sheet, 'Publish binder').click();
  await see(sheet, 'blocked language');
  assert.equal((await read()).visibility, 'private');
  await button(sheet, 'Back').click();
  assert.equal(await quantity.count(), 2);
  await sheet.getByLabel('Binder title').fill('Chicago trades ' + 'W'.repeat(60));
  await button(sheet, 'Preview').click();
  await button(sheet, 'Publish binder').click();
  await sheet.waitFor({ state: 'hidden' });
  const published = await read();
  assert.equal(published.visibility, 'public');
  assert.equal(published.id, draft.id);
  assert.deepEqual(Object.fromEntries(published.items.map(item => [item.kind, item.quantity])), { available: 2, wanted: 1 });
  assert.equal((await (await call('me/binder')).json()).settings.public, false);
  await button(page, 'Event binders').click();
  await button(sheet, /Ascent Auckland/).click();
  await button(sheet, /Select .*available/).click();
  await button(sheet, 'Add to general binder').click();
  await sheet.getByRole('combobox', { name: 'List', exact: true }).selectOption('wanted');
  const search = sheet.getByRole('combobox', { name: 'Search cards' });
  await search.fill(cards[2].name);
  await sheet.getByRole('listbox').getByText(cards[2].name, { exact: true }).first().click();
  await button(sheet, 'Add card').click();
  const added = button(sheet, 'Select ' + cards[2].name);
  await added.waitFor();
  assert.equal(await added.getAttribute('aria-pressed'), 'false');
  assert.equal(await sheet.locator('[aria-pressed=true]').count(), 1);
  await added.click();
  await review.click();
  await button(sheet, 'Save privately').click();
  await sheet.waitFor({ state: 'hidden' });
  const auckland = (await (await call('me/event-binders/2027-01')).json()).binder;
  assert.equal(auckland.items.find(item => item.kind === 'wanted').cardName, cards[2].name);
  assert.equal((await read()).visibility, 'public');
  console.log('Event creation, validation, private save and publication passed at', page.viewportSize().width);
}

async function directoryJourney(browser, env, owner) {
  const chicago = origin + '/trade/events/ascent-chicago-2027';
  const visitor = await browser.newPage({ viewport: { width: 360, height: 820 }, reducedMotion: 'reduce' });
  await visitor.route(endpoint + '/v1/**', async route => {
    const request = route.request();
    const response = await worker.fetch(new Request(request.url(), { method: request.method(), headers: { Origin: origin } }), env);
    await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
  });
  await visitor.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async value => { window.copied = value; } } });
  });
  await visitor.goto(origin + '/trade/events', { timeout: 60000 });
  await visitor.getByRole('link', { name: 'Ascent Auckland' }).click();
  await see(visitor, 'Be the first to publish');
  await visitor.getByRole('link', { name: 'All trade events' }).click();
  await visitor.getByRole('link', { name: 'Ascent Chicago' }).click();
  await see(visitor, '2 binders');
  await visitor.getByRole('link', { name: 'Sign in to trade' }).waitFor();
  await button(visitor, 'Copy link').click();
  assert.equal(await visitor.evaluate(() => window.copied), chicago);
  const search = visitor.getByRole('searchbox', { name: 'Card or trader' });
  await search.fill('nobody123');
  await search.press('Enter');
  await see(visitor, 'No matching binders');
  await search.fill(cards[0].name);
  await visitor.getByRole('combobox', { name: 'Listings' }).selectOption('available');
  const alice = visitor.getByRole('link', { name: /alice · Chicago trades/ });
  await alice.waitFor();
  const filtered = visitor.url();
  assert.ok(filtered.includes('kind=available'));
  assert.equal(await visitor.getByRole('link', { name: /bruno · Chicago trades/ }).count(), 0);
  assert.equal(await visitor.evaluate(() => document.documentElement.scrollWidth), 360);
  await alice.click();
  await see(visitor, 'Wanted (1)');
  await button(visitor, 'Copy link').click();
  const direct = await visitor.evaluate(() => window.copied);
  assert.ok(direct.startsWith(chicago + '/binders/'));
  assert.equal(await visitor.evaluate(() => document.documentElement.scrollWidth), 360);
  await visitor.goBack();
  await alice.waitFor();
  assert.equal(visitor.url(), filtered);
  assert.equal(await search.inputValue(), cards[0].name);
  await visitor.goto(direct.replace('ascent-chicago', 'ascent-auckland'));
  await see(visitor, 'This event or binder is unavailable');
  await visitor.goto(direct);
  await see(visitor, 'Wanted (1)');

  const page = owner.page;
  await page.getByRole('link', { name: 'Trade events', exact: true }).click();
  await page.getByRole('link', { name: 'Ascent Chicago' }).click();
  await page.getByRole('link', { name: 'Edit my binder' }).click();
  const sheet = page.getByRole('dialog');
  await button(sheet, 'Unpublish').click();
  await sheet.waitFor({ state: 'hidden' });
  await visitor.reload();
  await see(visitor, 'This event or binder is unavailable');
  await visitor.goto(chicago);
  await see(visitor, '1 binder');
  assert.equal(await alice.count(), 0);
  await visitor.close();
  console.log('Public event links, back navigation, filters, private membership and unpublishing passed.');
}

async function shortcuts(env, players) {
  const card = cards[2], edition = card.editions[0];
  const path = 'me/event-binders/2027-03';
  const binders = [];
  for (const [index, { call }] of players.entries()) {
    const { items } = await (await call('me/binder')).json();
    const listingId = items.find(i => i.kind === 'available').id;
    await env.ACCOUNT_DB.prepare(`INSERT INTO collection_printing_entries
      (user_id,card_uuid,card_name,edition_uuid,owned_quantity,updated_at,finish) VALUES(?,?,?,?,1,'now','foil')`)
      .bind(index ? 'bruno' : 'alice', card.uuid, card.name, edition.uuid).run();
    assert.equal((await call(path, 'PUT', { visibility: 'public', entries: [{ listingId, quantity: 1 }] })).status, 200);
    binders.push((await (await call(path)).json()).binder);
  }
  for (const [index, { page, call }] of players.entries()) {
    const sheet = page.getByRole('dialog');
    const width = page.viewportSize().width;
    page.setDefaultTimeout(60000);
    page.on('pageerror', e => console.log(e.message));
    const check = async () => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.deepEqual(await sheet.locator('button:visible,select:visible,input[type=number]:visible').evaluateAll(nodes =>
        nodes.filter(n => n.offsetHeight < 48 || n.offsetWidth < 48).map(n => n.innerText)), []);
    };
    try {
      await page.goto(origin + '/cards/' + card.slug + '?edition=' + edition.uuid, { timeout: 60000 });
      const collection = page.getByRole('region', { name: 'Your collection' });
      await collection.getByText('Trade & wants', { exact: true }).press('Enter');
      const finish = collection.getByLabel('Trade finish');
      await finish.selectOption('nonfoil');
      assert.ok(await button(page, 'Offer for trade').isDisabled());
      await button(page, 'Add to wants').click();
      await sheet.getByLabel('Destination').waitFor();
      assert.equal(await sheet.getByLabel('Finish').inputValue(), 'nonfoil');
      await page.keyboard.press('Escape');
      await sheet.waitFor({ state: 'hidden' });
      await finish.selectOption('foil');
      await button(page, 'Offer for trade').press('Enter');
      await sheet.getByLabel('Destination').waitFor();
      assert.equal(await sheet.getByLabel('Printing').inputValue(), edition.uuid);
      assert.equal(await sheet.getByLabel('Finish').inputValue(), 'foil');
      await check();
      await button(sheet, 'Save selected cards').click();
      await button(sheet, 'Retry save').click();
      await see(sheet, 'Saved to binder');
      await button(sheet, 'Done').click();
      await page.goto(origin + '/collection?collection-q=' + encodeURIComponent(card.name), { timeout: 60000 });
      const listed = page.locator('article').filter({ hasText: card.name }).filter({ hasText: '1 listed for trade' });
      const add = listed.getByRole('button', { name: 'Add to trade binder' });
      await add.click({ trial: true });
      const position = await page.evaluate(() => [location.href, scrollY]);
      await add.press('Enter');
      await see(sheet, 'Already listed');
      await sheet.getByLabel('Destination').selectOption('2027-03');
      await see(sheet, 'Event 0');
      await check();
      await page.screenshot({path:'/tmp/merge5-' + width + '.png'});
      await button(sheet, 'Publish selected cards').click();
      await see(sheet, 'Saved to binder');
      await button(sheet, 'Done').click();
      await sheet.waitFor({state:'hidden'});
      assert.deepEqual(await page.evaluate(() => [location.href, scrollY]), position);
      await page.getByRole('button', { name: 'Select', exact:true }).click();
      await button(page, 'Select ' + card.name).first().click();
      await button(page, 'Add to trade binder').click();
      await see(sheet, 'Already listed');
      await button(sheet, 'Done').click();
      const { items } = await (await call('me/binder')).json();
      const foil = items.filter(i => i.editionUuid === edition.uuid);
      assert.deepEqual(foil.map(i => [i.quantity, i.finish]), [[1,'foil']]);
      assert.equal((await (await call(path)).json()).binder.entries.find(e => e.listingId === foil[0].id).quantity, 1);
      assert.equal((await (await call('me/collection')).json()).entries.find(e => e.editionUuid === edition.uuid).ownedQuantity, 1);
      await page.goto(origin + '/collection?collection-edition=' + edition.set.prefix, { timeout: 60000 });
      const grid = page.getByRole('region', {name:'Set printings'});
      await grid.getByRole('button', {name:'Select',exact:true}).click();
      const picks = grid.locator('article button[aria-pressed]');
      await picks.nth(0).click();
      await picks.nth(1).click();
      await button(grid, 'Add to trade binder (2)').click();
      await sheet.getByLabel('Destination').waitFor();
      assert.equal(await sheet.locator('article').count(), 2);
      assert.ok(await sheet.getByLabel('Printing').first().isDisabled());
      await check();
      await page.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden'});
      await page.goto(origin + '/trade/events/ascent-chicago-2027/binders/' + binders[1-index].id);
      await button(page, 'How did the trade go?').press('Enter');
      await sheet.getByLabel('Completed', {exact:true}).waitFor();
      await check();
      assert.equal(await sheet.locator(':checked').count(), 0);
      for (const label of ['Completed', 'Partially completed']) {
        await sheet.getByLabel(label, {exact:true}).check();
        await button(sheet, 'Save privately').click();
        await see(sheet, 'Saved privately');
      }
      await sheet.getByLabel('In-person exchange').selectOption('');
      await sheet.getByLabel("Didn't trade").check();
      await button(sheet, 'Save privately').click();
      await see(sheet, 'Saved privately');
      assert.equal(await sheet.locator('option').count(), 3);
      await page.screenshot({path:'/tmp/outcome5-' + width + '.png'});
      console.log('Shortcut and outcome journey passed at', width);
    } catch (error) {
      console.log(page.url(), (await page.locator('body').innerText()).slice(0,900), await sheet.allTextContents());
      throw error;
    }
  }
}

async function wishlistJourney({ page, call }, index) {
  const dialog = page.getByRole('dialog');
  const open = button(page, 'Import deck wants');
  const want = cards[1 - index];
  const layout = async () => {
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth && [...el.querySelectorAll('button,select,input:not([type=checkbox])')]
      .filter(n => n.offsetWidth).every(n => n.offsetHeight >= 48 && n.offsetWidth >= 48)));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
  };
  const priority = page.getByRole('combobox', { name: /Private priority/ }).first();
  await priority.selectOption('high');
  await see(page, 'priority saved');
  await page.reload();
  assert.equal(await priority.inputValue(), 'high');
  await open.press('Enter');
  await see(dialog, 'No saved decks');
  await layout();
  await tab(dialog, 'Paste list').press('Enter');
  await dialog.getByLabel('Deck list').fill('5 ' + want.name + '\nSideboard\n1 ' + cards[3].name);
  await button(dialog, 'Review missing cards').click();
  await see(dialog, '2 to add');
  assert.equal(await dialog.locator('article').count(), 1);
  await layout();
  const field = dialog.getByRole('spinbutton');
  await field.fill('3');
  assert.ok(await button(dialog, 'Add to wants').isDisabled());
  await field.fill('2');
  await button(dialog, 'Add to wants').click();
  await button(dialog, 'Retry save').waitFor();
  assert.equal(await field.inputValue(), '2');
  await button(dialog, 'Retry save').click();
  await dialog.waitFor({ state: 'hidden' });
  await see(page, 'Added 2 copies');
  const binder = (await (await call('me/binder')).json());
  const wanted = binder.items.filter(row => row.kind === 'wanted');
  assert.deepEqual(wanted.map(row => row.quantity), [5]);
  assert.equal(binder.priorities[wanted[0].id], 'high');
  const decksUrl = endpoint + '/v1/me/decks';
  // StrictMode can request the library twice. Hold both reads until the loading state is visible.
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(decksUrl, async route => {
    await pending;
    await route.fulfill({ status: 503, json: { error: 'Offline' } });
  });
  await open.click();
  await see(dialog, 'Loading decks');
  release();
  await button(dialog, 'Retry').waitFor();
  await page.route(decksUrl, route => route.fulfill({ json: { decks: [{ id: 'test', title: 'Long title '.repeat(16),
    decklist: { main: [{ card: want.name, quantity: 5 }], material: [], sideboard: [] } }] } }));
  await button(dialog, 'Retry').click();
  await dialog.getByLabel('Saved deck').selectOption('test');
  await layout();
  await button(dialog, 'Review missing cards').click();
  await see(dialog, 'No missing copies');
  await page.keyboard.press('Escape');
  await button(dialog, 'Discard changes').click();
  await dialog.waitFor({ state: 'hidden' });
  await button(page, 'Create event binder').press('Enter');
  await button(dialog, /Ascent Chicago/).click();
  await button(dialog, /Review all wants/).press('Enter');
  await layout();
  assert.equal(await dialog.locator('article').count(), 1);
  assert.equal(await field.inputValue(), '5');
  const path = 'me/event-binders/2027-03';
  assert.equal((await call(path)).status, 404);
  await field.fill('2');
  await button(dialog, 'Save privately').click();
  await dialog.waitFor({ state: 'hidden' });
  await call('me/binder/items', 'POST', { kind: 'wanted', cardUuid: cards[3].uuid, cardName: cards[3].name, quantity: 1 });
  const event = (await (await call(path)).json()).binder;
  assert.equal(event.visibility, 'private');
  assert.deepEqual(event.entries, [{ listingId: wanted[0].id, quantity: 2 }]);
  console.log('Wishlist import, private priority and event draft passed at', page.viewportSize().width);
}

async function coordination(env, alice, bruno) {
  const event = '/trade/events/ascent-chicago-2027';
  const now = Date.now();
  // A disposable mapping to an existing tournament fixture. Never seed this in a migration.
  await env.ACCOUNT_DB.prepare("UPDATE trade_event_catalog SET verified_omnidex_id=68510,starts_at=?,ends_at=? WHERE id='2027-03'")
    .bind(new Date(now-60000).toISOString(), new Date(now+3600000).toISOString()).run();
  async function layout(page, controls) {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
    for (const control of controls) {
      const box = await control.boundingBox();
      assert.ok(box.height >= 48 && box.width >= 48);
    }
  }
  for (const { page, call } of [alice, bruno]) {
    const { items } = await (await call('me/binder')).json();
    const extra = await call('me/binder/items', 'POST', {
      kind: 'wanted', cardUuid: cards[2].uuid, cardName: cards[2].name, quantity: 1, finish: 'unspecified',
    });
    assert.equal(extra.status, 201);
    assert.equal((await call('me/event-binders/2027-03', 'PUT', {
      visibility: 'public', entries: items.map(item => ({ listingId: item.id, quantity: 1 })),
    })).status, 200);
    console.log('Checking mapped tournament at', page.viewportSize().width);
    await page.goto(origin + '/events/68510', { timeout: 60000 });
    const link = page.getByRole('link', { name: 'Trade at this event' });
    await link.waitFor({ timeout: 60000 });
    assert.equal(await link.getAttribute('href'), event);
    await link.press('Enter');
    const day = page.getByRole('link', { name: 'Event day' });
    await day.waitFor();
    await layout(page, [day]);
    await day.press('Enter');
    await see(page, 'I have (1)');
    await see(page, 'I want (1)');
    await see(page, cards[0].name);
    await see(page, cards[1].name);
    assert.equal(await page.getByText(cards[2].name, { exact: true }).count(), 0);
    const offers = page.getByRole('link', { name: 'My event offers' });
    await layout(page, [offers]);
    await offers.press('Enter');
    await see(page, 'No offers match these filters');
    assert.equal(await page.getByRole('combobox', { name: 'Trade event', exact: true }).inputValue(), 'ascent-chicago-2027');
  }
  const a = alice.page, b = bruno.page;
  console.log('Starting event counteroffer');
  await a.goto(origin + event + '?matches=1');
  await button(a, 'Build offer').press('Enter');
  await button(a, 'Send offer').click();
  await see(a, 'Offer sent');
  await a.getByRole('status').getByRole('link', { name: 'My event offers' }).press('Enter');
  await see(a, 'Waiting for a response');
  await b.reload();
  await button(b, 'Counter').click();
  await button(b, 'Send counteroffer').click();
  await see(b, 'Waiting for a response');
  await a.reload();
  await button(a, 'Accept').click();
  await button(a, 'Mark my cards sent').waitFor();
  await b.reload();
  for (const [page, note] of [[a, 'Table 7'], [b, 'After round 2']]) {
    console.log('Checking meeting notes at', page.viewportSize().width);
    const add = button(page, 'Add meeting note');
    await add.waitFor();
    const select = page.getByRole('combobox', { name: 'Trade event', exact: true });
    const status = page.getByRole('combobox', { name: 'Trade status', exact: true });
    await layout(page, [select, status, add]);
    await select.selectOption('~');
    await see(page, 'No offers match these filters');
    await select.selectOption('ascent-chicago-2027');
    await add.waitFor();
    await status.selectOption('accepted');
    await page.waitForURL('**/looking-for?offers=ascent-chicago-2027&status=accepted');
    await add.press('Enter');
    const sheet = page.getByRole('dialog');
    const field = sheet.getByLabel(/Shared with/);
    const save = button(sheet, 'Save note');
    await field.fill('Sh1t');
    await layout(page, [field, save]);
    await save.click();
    await see(sheet, 'blocked language');
    assert.equal(await field.inputValue(), 'Sh1t');
    await field.fill(note);
    await save.press('Enter');
    await sheet.waitFor({ state: 'hidden' });
    await see(page, note);
  }
  for (const page of [a, b]) {
    await page.reload();
    await see(page, 'Table 7');
    await see(page, 'After round 2');
    await layout(page, [button(page, 'Edit meeting note')]);
    await page.goto(origin + '/trade/events/ascent-auckland-2027?day=1');
    await see(page, 'Event day is closed');
    assert.equal(await page.getByText('Table 7').count(), 0);
    console.log('Verified tournament, event day, filters and participant notes passed at', page.viewportSize().width);
  }

  const offers = origin + '/looking-for?offers=ascent-chicago-2027';
  async function inventory(player, expected) {
    const { entries } = await (await player.call('me/collection')).json();
    const { items } = await (await player.call('me/binder')).json();
    const available = items.find(item => item.kind === 'available');
    assert.deepEqual(entries.map(item => item.ownedQuantity).sort(), expected);
    assert.equal(available.reservedQuantity, expected.length === 1 ? 1 : 0);
    assert.equal(available.quantity, expected.length === 1 ? 3 : 2);
    const wants = items.filter(item => item.kind === 'wanted');
    assert.equal(wants.find(item => item.cardUuid === cards[2].uuid).quantity, 1);
    assert.equal(wants.find(item => item.cardUuid !== cards[2].uuid).quantity, expected.length === 1 ? 3 : 2);
  }
  for (const page of [a, b]) {
    await page.goto(offers + (page === b ? '&status=accepted' : ''));
    const review = button(page, 'Review in-person exchange');
    await review.waitFor();
    if (page === a) {
      await button(page, 'Cancel trade').press('Enter');
      await button(page, 'Cancel and release cards').waitFor();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    } else {
      await see(page, 'alice confirmed the exchange');
      assert.equal(await button(page, 'Mark my cards sent').count(), 0);
    }
    await layout(page, [review, button(page, 'Cancel trade')]);
    await review.press('Enter');
    const sheet = page.getByRole('dialog', { name: 'In-person exchange' });
    await see(sheet, 'You give × 1');
    await see(sheet, 'You receive × 1');
    await see(sheet, cards[0].name);
    await see(sheet, cards[1].name);
    assert.ok(await sheet.evaluate(el => el.scrollWidth <= el.clientWidth));
    const confirm = button(sheet, 'Confirm exchange');
    await layout(page, [confirm]);
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'hidden' });
    assert.ok(await review.evaluate(el => document.activeElement === el));
    await review.press('Enter');
    await confirm.press('Enter');
    if (page === b) {
      // The response was lost after both collections committed.
      await see(sheet, 'Failed to fetch');
      await confirm.press('Enter');
      await see(page, 'In-person trade completed');
      await see(page, 'No offers match these filters');
    } else {
      await see(page, 'You confirmed. Waiting for bruno');
      assert.equal(await button(page, 'Mark my cards sent').count(), 0);
      await layout(page, [button(page, 'Check exchange')]);
      for (const player of [alice, bruno]) await inventory(player, [3]);
    }
  }
  await button(a, 'Check exchange').press('Enter');
  await b.goto(offers);
  for (const player of [alice, bruno]) {
    await see(player.page, 'Both traders confirmed in person');
    assert.equal(await button(player.page, 'Review in-person exchange').count(), 0);
    await inventory(player, [1, 2]);
    console.log('In-person confirmation and exactly-once transfer passed at', player.page.viewportSize().width);
  }
}

async function journey(browser, env) {
  await env.ACCOUNT_DB.prepare("UPDATE trade_event_catalog SET publication_state='published' WHERE city IN ('Chicago','Auckland')").run();
  const alice = await openBinder(browser, env, 'alice', 0, 360);
  const bruno = await openBinder(browser, env, 'bruno', 1, 1280);
  if (process.argv.includes("--wishlist")) {
    const original = globalThis.fetch;
    env.ASSET_BASE_URL = 'https://catalog.example.test';
    globalThis.fetch = (url, init) => String(url) === env.ASSET_BASE_URL + '/data/card-printings.json'
      ? Promise.resolve(new Response(readFileSync(new URL('../data/card-printings.json', import.meta.url)))) : original(url, init);
    try {
      await wishlistJourney(alice, 0);
      await wishlistJourney(bruno, 1);
    } finally { globalThis.fetch = original; }
    return;
  }
  if (process.argv.includes("--shortcuts")) return shortcuts(env, [alice, bruno]);
  if (process.argv.includes("--coordination")) return coordination(env, alice, bruno);
  await eventJourney(alice);
  await eventJourney(bruno);
  const chicago = (await (await alice.call('me/event-binders/2027-03')).json()).binder;
  const direct = 'trade/events/ascent-chicago-2027/binders/' + chicago.id;
  assert.equal((await bruno.call(direct)).status, 200);
  await env.ACCOUNT_DB.prepare("INSERT INTO user_blocks(blocker_user_id,blocked_user_id,created_at) VALUES('alice','bruno','now')").run();
  assert.equal((await bruno.call(direct)).status, 404);
  await env.ACCOUNT_DB.prepare("DELETE FROM user_blocks WHERE blocker_user_id='alice' AND blocked_user_id='bruno'").run();
  assert.equal((await bruno.call(direct)).status, 200);
  for (const { page, call } of [alice, bruno]) {
    await page.goto(origin + '/trade/events/ascent-chicago-2027');
    await page.getByRole('link', { name: 'My event matches' }).press('Enter');
    await see(page, 'Mutual match');
    await see(page, 'They have what you want');
    await see(page, 'You have what they want');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width);
    const build = button(page, 'Build offer');
    assert.ok((await build.boundingBox()).height >= 48);
    await build.press('Enter');
    const dialog = page.getByRole('dialog');
    const quantities = dialog.getByRole('spinbutton');
    await quantities.first().waitFor();
    assert.deepEqual(await quantities.evaluateAll(nodes => nodes.map(n => n.value)), ['1', '1']);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    await dialog.getByLabel('Message').fill('At Chicago');
    const path = 'me/event-binders/2027-03';
    const { binder } = await (await call(path)).json();
    const visibility = async value => assert.equal((await call(path, 'PUT', {
      visibility: value, title: binder.title, entries: binder.entries,
    })).status, 200);
    await visibility('private');
    await button(dialog, 'Send offer').click();
    await see(dialog, 'Event match changed');
    assert.equal(await dialog.getByLabel('Message').inputValue(), 'At Chicago');
    await visibility('public');
    await button(dialog, 'Send offer').click();
    await see(page, 'Offer sent');
    const { trades } = await (await call('me/trades')).json();
    const offer = trades.find(t => t.status === 'sent');
    assert.equal(offer.event.slug, 'ascent-chicago-2027');
    assert.equal((await call('me/trades/' + offer.id, 'PATCH', { status: 'cancelled' })).status, 200);
    await page.goto(origin + '/looking-for');
    await tab(page, 'My binder').waitFor();
    console.log('Event matching, conflict and retry passed at', page.viewportSize().width);
  }
  await directoryJourney(browser, env, alice);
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
  await button(a, 'How did the trade go?').first().click();
  const outcome = a.getByRole('dialog');
  await outcome.getByLabel('Completed', { exact: true }).check();
  await button(outcome, 'Save privately').click();
  await see(outcome, 'Saved privately');
  await a.keyboard.press('Escape');
  await outcome.waitFor({ state: 'hidden' });
  await button(a, 'Mark my cards sent').waitFor();

  await tab(a, 'My binder').click();
  // Wait for the offers URL transition to commit before sampling the binder.
  await a.getByRole('tabpanel', { name: 'My binder' }).waitFor();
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
  const firstReceipt = b.waitForResponse(response =>
    response.request().method() === 'PATCH' && response.url().includes('/me/trades/'));
  await button(b, 'Confirm received').click();
  assert.equal((await firstReceipt).status(), 200);
  for (const { call } of [alice, bruno]) {
    const { items } = await (await call('me/binder')).json();
    assert.equal(items.find(item => item.kind === 'wanted' && item.cardUuid !== cards[2].uuid).quantity, 3);
  }
  await trades(a);
  await button(a, 'Confirm received').click();
  await a.locator('p').filter({ hasText: /^completed$/i }).first().waitFor();
  for (const { call } of [alice, bruno]) {
    const inventory = await (await call('me/collection')).json();
    assert.deepEqual(inventory.entries.map(entry => entry.ownedQuantity).sort(), [1, 2]);
    const { items } = await (await call('me/binder')).json();
    assert.equal(items.find(item => item.kind === 'available').reservedQuantity, 0);
    assert.equal(items.find(item => item.kind === 'wanted' && item.cardUuid !== cards[2].uuid).quantity, 2);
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
    EVENT_BINDERS_ENABLED: 'true',
    WRITE_RATE_LIMITER: { limit: async () => ({ success: true }) },
  });
  console.log('Two-account binder acceptance passed.');
} finally {
  await browser?.close();
  await runtime?.dispose();
  rmSync(directory, { recursive: true, force: true });
}
