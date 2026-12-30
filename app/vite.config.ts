import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { artistSocialManifest } from '../scripts/artist-social-manifest.mjs'

function championPortraits() {
  const { cards } = JSON.parse(readFileSync(new URL('../data/card-catalog.json', import.meta.url), 'utf8')) as {
    cards: { name: string; types: string[]; subtypes: string[]; editions: { image?: string; is_default?: boolean }[] }[];
  };
  const portraits: Record<string, string> = {};
  for (const card of cards) {
    if (!card.types.includes('CHAMPION')) continue;
    // Named spirits have a personal name before the comma, e.g. Kaze, Spirit of Wind.
    if (card.subtypes.includes('SPIRIT') && !card.name.includes(',')) continue;
    const name = card.name.split(',')[0].trim();
    const image = card.editions.find(edition => edition.is_default && edition.image)?.image
      ?? card.editions.find(edition => edition.image)?.image;
    portraits[name] ||= image ?? '';
  }
  return portraits;
}

// https://vite.dev/config/
export default defineConfig({
  // Served from fanofin.site's root (custom domain via public/CNAME), not a GitHub Pages
  // project subpath — '/' is Vite's default, set explicitly so it doesn't silently change if
  // someone later assumes a subpath deploy.
  base: '/',
  define: {
    __ARTIST_SOCIAL_IMAGES__: JSON.stringify(artistSocialManifest()),
    __WORDMARK_CHAMPIONS__: JSON.stringify(championPortraits()),
  },
  plugins: [react(), tailwindcss(), {
    name: 'version-social-image',
    transformIndexHtml(html) {
      return html.replaceAll('fan-of-insight-v1.jpg', 'fan-of-insight-v1.jpg?v=2')
    },
  }],
})
