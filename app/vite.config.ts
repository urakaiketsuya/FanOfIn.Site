import { readFileSync } from 'node:fs'
import { copyPagesAssets } from './pagesAssets.ts'
import { gzipSync } from 'node:zlib'
import { CATALOG_ASSET, encodeCatalog, type Catalog } from './src/lib/sync/catalogPayload.ts'
import { SECRET_CHAMPION_SOCIAL } from '../shared/src/secretChampions.ts'
import { defineConfig } from 'vite'
import { offlineShell } from './offlineShell.ts'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { artistSocialManifest } from '../scripts/artist-social-manifest.mjs'

const manifest = JSON.parse(readFileSync(new URL('./public/manifest.webmanifest', import.meta.url), 'utf8'));
const catalog: Catalog = JSON.parse(readFileSync(new URL('../data/card-catalog.json', import.meta.url), 'utf8'));

function championPortraits({ cards }: Catalog) {
  const portraits: Record<string, string> = {};
  for (const card of cards) {
    if (!card.types.includes('CHAMPION')) continue;
    // Named spirits have a personal name before the comma, e.g. Kaze, Spirit of Wind.
    if (card.subtypes.includes('SPIRIT') && !card.name.includes(',')) continue;
    const name = card.name.split(',')[0].trim();
    const image = card.editions.find(edition => "is_default" in edition && edition.is_default && edition.image)?.image
      ?? card.editions.find(edition => edition.image)?.image;
    portraits[name] ||= image ?? '';
  }
  // Keep the shared analysis bundle out of the navigation's startup path.
  for (const [name, card] of Object.entries(SECRET_CHAMPION_SOCIAL)) portraits[name] = card.path;
  return portraits;
}

// https://vite.dev/config/
export default defineConfig({
  // Served from fanofin.site's root (custom domain via public/CNAME), not a GitHub Pages
  // project subpath — '/' is Vite's default, set explicitly so it doesn't silently change if
  // someone later assumes a subpath deploy.
  base: '/',
  build: { copyPublicDir: false },
  define: {
    __ARTIST_SOCIAL_IMAGES__: JSON.stringify(artistSocialManifest()),
    __WORDMARK_CHAMPIONS__: JSON.stringify(championPortraits(catalog)),
  },
  plugins: [react(), tailwindcss(), offlineShell(), {
    name: 'pages-assets',
    apply: 'build',
    writeBundle({ dir }) {
      if (dir) copyPagesAssets(import.meta.dirname, dir);
    },
  }, {
    name: 'compact-card-catalog',
    apply: 'build',
    generateBundle() {
      const source = gzipSync(encodeCatalog(catalog), { level: 9 });
      this.emitFile({ type: 'asset', fileName: CATALOG_ASSET, source });
    },
  }, {
    name: 'web-app-manifest',
    transformIndexHtml() {
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' } },
        { tag: 'meta', attrs: { name: 'theme-color', content: manifest.theme_color } },
      ]
    },
  }, {
    name: 'version-social-image',
    transformIndexHtml(html) {
      return html.replaceAll('fan-of-insight-v1.jpg', 'fan-of-insight-v1.jpg?v=2')
    },
  }],
})
