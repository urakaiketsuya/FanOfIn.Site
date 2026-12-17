import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { buildPublicPages, publicEntries } from '../build-public-pages.mjs';
import { renderCommunityDeckPage } from '../../account-bff/lib/deck-page.ts';
import { canonicalSiteUrl } from '../../shared/src/seo.ts';
import { PUBLIC_PAGE_ROUTES } from '../../shared/src/seo.ts';
import { sitemapUrls, assertIndexableHtml, expectedPublicUrls } from '../check-indexing.mjs';
import { blogPostImage, blogPostPath, blogPosts, renderBlogMarkdown } from '../../app/src/features/blog/blogContent.ts';
const shell = await readFile(new URL('../../app/index.html', import.meta.url), 'utf8');
test('every public app entry, season and primer uses its directly served directory canonical', async () => {
  const urls = await expectedPublicUrls();
  for (const url of urls) assert.ok(url.endsWith('/'), url);
  for (const path of ['/cards', '/decks', '/decks/shared', '/cards/tags', '/archetypes/strategies', '/docs/api', '/timelines/combos']) assert.equal(canonicalSiteUrl(`${path}?q=test`), `https://fanofin.site${path}/`);
  for (const path of ['/account', '/decks/new', '/cards/tagging', '/archetypes/mine', '/collection']) assert.ok(!PUBLIC_PAGE_ROUTES.some(([route]) => route === path));
  assert.equal(canonicalSiteUrl('/decks/' + 'a'.repeat(32)), 'https://fanofin.site/decks/' + 'a'.repeat(32));
});
test('build supplies readable content for every public URL, preserves detail entries and is repeatable', async () => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'public-entry-'));
  try {
    await writeFile(path.join(outDir, 'index.html'), shell);
    await writeFile(path.join(outDir, 'sitemap.xml'), '<urlset><url><loc>https://fanofin.site/cards/test-card/</loc></url><url><loc>https://fanofin.site/seasons/retired/</loc></url><url><loc>https://fanofin.site/official-decks/retired/primer/</loc></url></urlset>');
    const expected = await expectedPublicUrls();
    assert.equal(await buildPublicPages({ outDir }), expected.length - 1);
    const xml = await readFile(path.join(outDir, 'sitemap.xml'), 'utf8');
    const urls = sitemapUrls(xml);
    assert.ok(urls.includes('https://fanofin.site/cards/test-card/'));
    assert.ok(!urls.some(url => url.includes('/retired/')));
    for (const url of expected) {
      assert.ok(urls.includes(url), url);
      const html = await readFile(path.join(outDir, new URL(url).pathname, 'index.html'), 'utf8');
      assertIndexableHtml(html, url);
      assert.equal((html.match(/public-entry-start/g) ?? []).length, url === 'https://fanofin.site/' ? 0 : 1);
    }
    const blog = await readFile(path.join(outDir, 'blog/index.html'), 'utf8');
    for (const post of blogPosts) {
      assert.ok(blog.includes(`href="${blogPostPath(post)}"`));
      const html = await readFile(path.join(outDir, blogPostPath(post), 'index.html'), 'utf8');
      assert.match(html, /<time datetime="\d{4}-\d{2}-\d{2}">/);
      assert.ok(html.includes(`property="og:image" content="https://fanofin.site${blogPostImage(post)}"`));
      const image = await readFile(path.join(outDir, blogPostImage(post)));
      assert.deepEqual([...image.subarray(0, 3)], [255, 216, 255]);
    }
    const testArticle = await readFile(path.join(outDir, 'blog/plan-your-first-four-turns/index.html'), 'utf8');
    assert.match(testArticle, /<aside class="result"><h3><a href="\/cards\/seething-intercession">Seething Intercession/);
    assert.match(testArticle, /<aside class="result"><h3><a href="\/decks\/97t7r">Jin tournament deck/);
    assert.match(testArticle, /Fortress RDO Store Championship/);
    assert.match(testArticle, /card=seething-intercession&amp;turn=4/);
    const story = await readFile(path.join(outDir, 'story/index.html'), 'utf8');
    const homeworld = await readFile(path.join(outDir, 'story/homeworld/index.html'), 'utf8');
    const asphodel = await readFile(path.join(outDir, 'story/asphodel/index.html'), 'utf8');
    assert.match(story, /og:description" content="Follow the Champions through the worlds/);
    assert.match(homeworld, /og:description" content="The Grand Archive watches over worlds/);
    for (const html of [story, homeworld]) {
      assert.match(html, /og:image" content="https:\/\/content\.gatcg\.com\/uploads\/The_Homeword_Title_Image/);
      assert.match(html, /og:image:width" content="1300"/);
      assert.match(html, /twitter:card" content="summary_large_image"/);
    }
    assert.match(asphodel, /og:image" content="[^"]*Tower_of_Dis[^"]*\.png"/);
    assert.match(asphodel, /og:image:type" content="image\/png"/);
    const primer = await readFile(path.join(outDir, 'official-decks/ciel-mirages-grave/primer/index.html'), 'utf8');
    assert.match(primer, /Opening turns/); assert.match(primer, /Ombreux Chevalier/); assert.match(primer, /<img/);
    await buildPublicPages({ outDir });
    assert.equal(await readFile(path.join(outDir, 'sitemap.xml'), 'utf8'), xml);
    const home = await readFile(path.join(outDir, 'index.html'), 'utf8');
    assert.ok(home.includes('<div id="root"></div>'));
    const deckHtml = renderCommunityDeckPage(home, { publicSlug: 'a'.repeat(32), title: 'Published deck', description: 'Community deck', visibility: 'public', owner: { displayName: 'Player' }, decklist: { material: [], main: [] } });
    assertIndexableHtml(deckHtml, 'https://fanofin.site/decks/' + 'a'.repeat(32));
    assert.equal((deckHtml.match(/application\/ld\+json/g) ?? []).length, 1);
  } finally { await rm(outDir, { recursive: true, force: true }); }
});
test('editorial display text is escaped and missing primer sources fail before rendering', () => {
  const data = { cards: [], index: { seasons: [], events: [] }, primers: [], official: { decks: [] }, stats: { cards: [] }, spoilers: { cards: [] }, stores: { stores: [] }, teams: { teams: [] }, achievements: { definitions: [] }, tags: { tags: [], cards: {}, editions: {} }, strategies: { entries: [{ definition: { name: '</script><img>' }, coreCards: [], description: '<script>bad()</script>' }] }, changelog: { entries: [] }, matches: { matches: [] } };
  const entry = publicEntries(data).find(entry => entry.route === '/archetypes/strategies');
  assert.match(entry.body, /&lt;script&gt;/); assert.doesNotMatch(entry.body, /<script>/);
  assert.throws(() => publicEntries({ ...data, primers: [{ deckId: 'missing' }] }), /Missing official deck/);
});

test('article Markdown preserves local links and blocks raw HTML and unsafe link protocols', () => {
  const html = renderBlogMarkdown('<script>bad()</script>\n\n[card](/cards/example) [unsafe](javascript:alert%281%29)');
  assert.match(html, /href="\/cards\/example"/);
  assert.doesNotMatch(html, /<script>|href="javascript:/);
});
