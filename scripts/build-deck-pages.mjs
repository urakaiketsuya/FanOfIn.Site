import { readdir, readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { SECRET_CHAMPIONS, secretChampionPortrait, secretDeckChampion } from '../shared/src/secretChampions.ts';
import { canonicalSiteUrl } from '../shared/src/seo.ts';
import { decodeCardLines } from '../shared/src/analysis-types.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

// Stage the rollout with independently played builds; generating every historical
// build would exceed the remaining GitHub Pages size budget with the current data.
export function collectDeckPages(partitions) {
  const builds = new Map();
  for (const partition of partitions) {
    const cards = new Map(partition.cards.decks.map(deck => [deck.deckId, deck]));
    for (const sighting of partition.popularity.entries) {
      if (!cards.has(sighting.deckId)) throw new Error(`Missing cards for ${sighting.deckId}`);
      const hash = sighting.deckHash;
      if (!/^[a-z0-9]{1,7}$/.test(hash ?? '')) throw new Error(`Invalid tournament deck hash: ${hash}`);
      let build = builds.get(hash);
      if (!build) {
        const source = cards.get(sighting.deckId);
        const sections = ['material', 'main'].map(key => {
          const lines = decodeCardLines(source[key], partition.cards.cardNames);
          if (lines.some(line => !line.name || !Number.isSafeInteger(line.quantity) || line.quantity <= 0)) {
            throw new Error(`Invalid card lines for ${sighting.deckId}`);
          }
          return { name: key === 'main' ? 'Main' : 'Material', lines };
        });
        const secret = secretDeckChampion({
          main: sections[1].lines.map(({ name: card, quantity }) => ({ card, quantity })),
          material: sections[0].lines.map(({ name: card, quantity }) => ({ card, quantity })),
        });
        build = { hash, secret, champion: secret || sighting.championName || 'Grand Archive TCG', players: new Set(), sections };
        builds.set(hash, build);
      }
      build.players.add(sighting.player);
    }
  }
  return [...builds.values()].filter(build => build.players.size > 1).sort((a, b) => a.hash.localeCompare(b.hash));
}

export function renderDeckPage(shell, build, catalog = new Map()) {
  const title = `${build.champion} deck · Fan of Insight`;
  const description = `A popular ${build.champion} decklist, independently played by ${build.players.size} players.`;
  const url = canonicalSiteUrl(`/decks/${build.hash}`);
  // The readable initial root is replaced by React on startup. Assets and the
  // protected source app/index.html remain untouched.
  let html = shell.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escape(title)}</title>`);
  for (const [attribute, name, value] of [
    ['name', 'description', description], ['property', 'og:title', title],
    ['property', 'og:description', description], ['property', 'og:url', url],
    ['name', 'twitter:title', title], ['name', 'twitter:description', description],
  ]) {
    const tag = new RegExp(`<meta\\b[^>]*\\b${attribute}=["']${name}["'][^>]*>`, 'i');
    if (!tag.test(html)) throw new Error(`Build shell is missing ${name}`);
    html = html.replace(tag, () => `<meta ${attribute}="${name}" content="${escape(value)}" />`);
  }
  html = html.replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi, '');
  html = html.replace('</head>', `<link rel="canonical" href="${url}" />\n</head>`);
  const championCard = build.sections.filter(section => section.name === 'Material')
    .flatMap(section => section.lines).map(line => catalog.get(line.name))
    .filter(card => card?.types?.includes('CHAMPION'))
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))[0];
  const secretCard = build.secret ? catalog.get(SECRET_CHAMPIONS[build.secret]) : undefined;
  const portrait = secretCard ? secretChampionPortrait(secretCard) : championCard && { name: championCard.name, image: championCard.editions?.[0]?.image };
  const artworkPath = portrait?.image;
  const image = /^\/cards\/images\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(artworkPath ?? '')
    ? `https://api.gatcg.com${artworkPath}` : undefined;
  if (image) {
    for (const [attribute, name, value] of [
      ['property', 'og:image', image], ['name', 'twitter:image', image],
      ['property', 'og:image:alt', portrait.name], ['name', 'twitter:image:alt', portrait.name],
    ]) {
      html = html.replace(new RegExp(`<meta\\b[^>]*\\b${attribute}=["']${name}["'][^>]*>`, 'gi'), '');
      html = html.replace('</head>', () => `<meta ${attribute}="${name}" content="${escape(value)}" />\n</head>`);
    }
    // The catalog card is portrait art, not the default site's landscape image.
    html = html.replace(/<meta\b[^>]*\bproperty=["']og:image:(width|height|type)["'][^>]*>/gi, '');
  }
  const structured = {
    '@context': 'https://schema.org', '@type': 'WebPage', url, name: title, description,
    ...(image ? { image } : {}),
    mainEntity: {
      '@type': 'ItemList', name: `${build.champion} deck cards`,
      itemListElement: build.sections.flatMap(section => section.lines.map(line => ({
        '@type': 'ListItem', name: `${section.name}: ${line.quantity} × ${line.name}`,
        ...(catalog.get(line.name)?.slug ? { url: `https://fanofin.site/cards/${encodeURIComponent(catalog.get(line.name).slug)}` } : {}),
      }))).map((item, index) => ({ ...item, position: index + 1 })),
    },
  };
  html = html.replace('</head>', () => `<script id="deck-structured-data" data-canonical="${url}" type="application/ld+json">${JSON.stringify(structured).replace(/</g, '\\u003c')}</script>\n</head>`);
  const sections = build.sections.map(section => `<section><h2>${section.name} · ${section.lines.reduce((sum, line) => sum + line.quantity, 0)}</h2><ul>${section.lines.map(line => {
    const card = catalog.get(line.name);
    const label = `${line.quantity} × ${escape(line.name)}`;
    return `<li>${card?.slug ? `<a href="/cards/${encodeURIComponent(card.slug)}">${label}</a>` : label}</li>`;
  }).join('')}</ul></section>`).join('');
  const content = `<main class="deck-entry"><a href="/decks">Fan of Insight · Decks</a><h1>${escape(build.champion)} deck</h1><p>${escape(description)}</p>${sections}</main>`;
  if (!/<div id="root"><\/div>/.test(html)) throw new Error('Build shell is missing empty root');
  return html.replace('<div id="root"></div>', () => `<div id="root"><style>.deck-entry{max-width:64rem;margin:auto;padding:1rem;overflow-wrap:anywhere}.deck-entry h1{font-size:2rem}.deck-entry h2{font-size:1.25rem;margin-top:1.5rem}.deck-entry ul{list-style:none;padding:0}.deck-entry li{min-height:48px}.deck-entry a{display:inline-flex;align-items:center;min-height:48px;text-decoration:underline}.deck-entry a:focus-visible{outline:2px solid currentColor;outline-offset:2px}</style>${content}</div>`);
}

export async function buildDeckPages({ dataDir = path.join(root, 'data'), outDir = path.join(root, 'app/dist') } = {}) {
  const directory = path.join(dataDir, 'analysis/deck-details');
  const files = (await readdir(directory)).filter(file => /^[0-9a-f]{2}\.json$/.test(file)).sort();
  if (files.length !== 256) throw new Error(`Expected 256 deck partitions, found ${files.length}`);
  const partitions = [];
  for (const file of files) partitions.push(JSON.parse(await readFile(path.join(directory, file), 'utf8')));
  const pages = collectDeckPages(partitions);
  const catalogData = JSON.parse(await readFile(path.join(dataDir, 'card-catalog.json'), 'utf8'));
  const catalog = new Map(catalogData.cards.map(card => [card.name, card]));
  const shell = await readFile(path.join(outDir, 'index.html'), 'utf8');
  // Render before removing old output so malformed inputs fail without partial output.
  const rendered = pages.map(build => ({ hash: build.hash, html: renderDeckPage(shell, build, catalog) }));
  // Read the pipeline sitemap source each time, so rebuilding cannot retain stale decks.
  const sitemapSource = await readFile(path.join(root, 'app/public/sitemap.xml'), 'utf8');
  if (!sitemapSource.includes('</urlset>')) throw new Error('Invalid source sitemap');
  const sitemap = sitemapSource.replace('</urlset>', `${pages.map(build => `  <url><loc>${canonicalSiteUrl(`/decks/${build.hash}`)}</loc></url>`).join('\n')}\n</urlset>`);
  if ((sitemap.match(/<loc>/g) ?? []).length > 50000) throw new Error('Sitemap exceeds URL limit');
  const output = path.join(outDir, 'decks');
  await rm(output, { recursive: true, force: true });
  for (const page of rendered) {
    const directory = path.join(output, page.hash);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'index.html'), page.html);
  }
  await writeFile(path.join(outDir, 'sitemap.xml'), sitemap);
  console.log(`Deck entry pages: ${pages.length} independently played tournament builds`);
  return pages.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await buildDeckPages();
