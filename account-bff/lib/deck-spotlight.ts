import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp, { type OverlayOptions } from "sharp";
import type { Card } from "../../shared/src/api-types.js";
import { SECRET_CHAMPIONS, SECRET_CHAMPION_SOCIAL, secretChampionPortrait, secretDeckChampion } from "../../shared/src/secretChampions.js";
import type { PublicDeck } from "../../shared/src/saved-deck-types.js";

import spoilerCatalog from "../../data/reference/card-spoilers-2026-11-01.json" with { type: "json" };
import { readBytes } from "./http-response.js";

const FONT = fileURLToPath(new URL("../assets/Inter.ttf", import.meta.url));
export const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
export const cleanText = (value: string, limit: number): string => {
  const text = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return [...text].length > limit ? [...text].slice(0, limit - 1).join("") + "…" : text;
};
export function spotlightText(deck: PublicDeck) {
  return {
    title: cleanText(deck.title, 160) || "Shared deck",
    author: cleanText(deck.owner.displayName, 80) || "Community player",
    description: cleanText(deck.description, 240) || "View the published decklist on Fan of Insight.",
  };
}
export function spotlightRevision(deck: PublicDeck): string {
  const inputs = ["spotlight-v2", deck.format, signatureNames(deck), deck.decklist.main,
    spotlightText(deck), deck.championName, deck.decklist.material, deck.publishedAt];
  return createHash("sha256").update(JSON.stringify(inputs)).digest("hex").slice(0, 20);
}

function championSelection(deck: PublicDeck, cards: Card[]) {
  const secret = secretDeckChampion(deck.decklist);
  if (secret) {
    const key = SECRET_CHAMPIONS[secret].toLowerCase();
    const card = cards.find(candidate => candidate.name.trim().toLowerCase() === key);
    const line = deck.decklist.main.find(candidate => candidate.quantity > 0 && candidate.card.trim().toLowerCase() === key);
    return card && { card, path: secretChampionPortrait(card, line?.printings?.find(printing => printing.quantity > 0)?.editionUuid).image };
  }
  const lines = new Map(deck.decklist.material.filter(line => line.quantity > 0).map(line => [line.card, line]));
  const champion = cards.filter(card => card.types.includes("CHAMPION") && lines.has(card.name))
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || a.name.localeCompare(b.name))[0];
  if (!champion) return undefined;
  const line = lines.get(champion.name)!;
  const selected = champion.editions.find(edition => edition.uuid === line.printings?.find(printing => printing.quantity > 0)?.editionUuid);
  return { card: champion, path: (selected ?? champion.editions[0])?.image };
}

export function championEdition(deck: PublicDeck, cards: Card[]) {
  return championSelection(deck, cards)?.path;
}

export async function championArtwork(deck: PublicDeck, fetcher: typeof fetch = fetch) {
  return (await loadChampion(deck, fetcher))?.artwork;
}

/** Only catalog-owned image paths reach the network, never deck-authored URLs. */
export async function loadChampion(deck: PublicDeck, fetcher: typeof fetch = fetch) {
  const secret = secretDeckChampion(deck.decklist);
  const local = spoilerCatalog.cards.filter(card => card.types.includes("CHAMPION") &&
    deck.decklist.material.some(line => line.quantity > 0 && line.card === card.name))
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))[0];
  if (!secret && !deck.championName && !local) return undefined;
  let selected: ReturnType<typeof championSelection>;
  try {
    const params = new URLSearchParams({ name: secret ? SECRET_CHAMPIONS[secret] : deck.championName || local.name, page_size: "100" });
    if (!secret) params.set("type", "CHAMPION");
    const result = await fetcher(`https://api.gatcg.com/cards/search?${params}`, { redirect: "error", signal: AbortSignal.timeout(3000) });
    const catalog = JSON.parse((await readBytes(result, 3_000_000)).toString()) as { data: Card[] };
    selected = championSelection(deck, catalog.data);
  } catch { /* Use the catalog-verified default portrait for a qualifying deck. */ }
  const path = selected?.path ?? (secret ? SECRET_CHAMPION_SOCIAL[secret].path : undefined);
  if (!path && !secret && local) {
    return { card: { name: local.name, element: local.elements[0], classes: local.classes },
      artwork: await fetchArt(local.image, fetcher, true) };
  }
  return { card: selected?.card, artwork: await fetchArt(path, fetcher) };
}

async function fetchArt(path: string | undefined, fetcher: typeof fetch, spoiler = false) {
  try {
    if (!path) return;
    const url = spoiler
      ? /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path) && `https://fanofin.site/images/spoilers/${path}`
      : /^\/cards\/images\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path) && `https://api.gatcg.com${path}`;
    if (!url) return;
    const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(3000) });
    if (!/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get("content-type") ?? "")) return undefined;
    return await readBytes(response, 6_000_000);
  } catch { return undefined; }
}

async function textLayer(text: string, size: number, width: number, maxHeight: number, color: string, bold = false) {
  for (let fontSize = size; fontSize >= 16; fontSize -= 2) {
    const rendered = await sharp({ text: { text: `<span foreground="${color}">${escapeHtml(text)}</span>`, font: `Inter ${bold ? "Bold " : ""}${fontSize}`, fontfile: FONT, width, wrap: "word-char", rgba: true, dpi: 72 } }).png().toBuffer({ resolveWithObject: true });
    if (rendered.info.height <= maxHeight || fontSize === 16) return rendered;
  }
  throw new Error("Unable to render text");
}

/** Resolve only published main-deck names and catalog-owned image paths. */
export function signatureNames(deck: PublicDeck) {
  const main = new Set(deck.decklist.main.filter(line => line.quantity > 0).map(line => line.card));
  return [...new Set(deck.signatureCards ?? [...main])].filter(name => main.has(name)).slice(0, 2);
}

export async function signatureArtwork(deck: PublicDeck, name: string, fetcher: typeof fetch = fetch) {
  const line = deck.decklist.main.find(line => line.card === name && line.quantity > 0);
  if (!line) return;
  try {
    const params = new URLSearchParams({ name, page_size: "100" });
    const result = await fetcher(`https://api.gatcg.com/cards/search?${params}`, { redirect: "error", signal: AbortSignal.timeout(3000) });
    const catalog = JSON.parse((await readBytes(result, 3_000_000)).toString()) as { data: Card[] };
    const card = catalog.data.find(candidate => candidate.name.toLowerCase() === name.toLowerCase());
    const printing = line.printings?.find(item => item.quantity > 0)?.editionUuid;
    const edition = card?.editions.find(item => item.uuid === printing) ?? card?.editions[0];
    if (edition?.image) return await fetchArt(edition.image, fetcher);
  } catch { /* The site may already have art for a newly announced card. */ }
  const local = spoilerCatalog.cards.find(card => card.name === name);
  return fetchArt(local?.image, fetcher, true);
}

const shade = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
  <defs>
    <linearGradient id="left"><stop offset=".39" stop-color="#19192f"/><stop offset=".7" stop-color="#19192f" stop-opacity="0"/></linearGradient>
    <linearGradient id="bottom" x2="0" y2="1"><stop stop-color="#14152c" stop-opacity="0"/><stop offset=".85" stop-color="#14152c" stop-opacity=".95"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#left)"/><rect y="350" width="1200" height="280" fill="url(#bottom)"/>
  <path d="M56 465H1144" stroke="#cdd6f4" opacity=".4"/>
  <g transform="translate(60 43)" fill="#cba6f7"><rect width="25" height="34" rx="4" transform="rotate(-19 12 35)" opacity=".45"/><rect x="5" width="25" height="34" rx="4" transform="rotate(13 17 35)"/><path d="M21 7L23 15L30 17L23 19L21 27L19 17L12 17L19 15Z" fill="#19192f"/></g>
</svg>`);

export async function renderSpotlight(deck: PublicDeck, artwork?: Buffer, thumbnails: (Buffer | undefined)[] = [], champion?: Pick<Card, "name" | "element" | "classes">): Promise<Buffer> {
  const { title, author } = spotlightText(deck);
  const overlays: OverlayOptions[] = [];
  if (artwork) {
    try {
      const source = sharp(artwork, { limitInputPixels: 20_000_000 });
      const { width, height } = await source.metadata();
      if (width && height) {
        const input = await source.extract({ left: Math.round(width * .098), top: Math.round(height * .132), width: Math.round(width * .826), height: Math.round(height * .475) })
          .resize(780, 630).png().toBuffer();
        overlays.push({ input, left: 420, top: 0 });
      }
    } catch { /* Retain the branded background for missing or corrupt artwork. */ }
  }
  const width = overlays.length ? 545 : 1080;
  overlays.push({ input: shade });
  async function label(value: string, left: number, top: number, size: number, maxWidth: number, height: number, color: string, bold = false) {
    const layer = await textLayer(value, size, maxWidth, height, color, bold);
    overlays.push({ input: layer.data, left, top });
  }
  const format = deck.format && deck.format !== "UNKNOWN" ? `   /   ${deck.format}` : "";
  await label("FAN OF INSIGHT", 107, 51, 25, 410, 34, "#cba6f7", true);
  await label(`GRAND ARCHIVE${format}`, 55, 134, 24, width, 34, "#89dceb", true);
  await label(title, 52, 192, 84, width, 174, "#ffffff", true);
  await label(`by ${author}`, 55, 384, 31, width, 62, "#cdd6f4");
  const names = signatureNames(deck);
  const identity = champion?.name || secretDeckChampion(deck.decklist) || deck.championName || "Grand Archive";
  await label(cleanText(identity, 70), 55, 496, 34, 630, 64, "#f5f5ff", true);
  const details = [champion?.element, ...(champion?.classes ?? [])].filter(Boolean).join("  ·  ");
  await label(details || "Fan of Insight", 56, 573, 23, 630, 40, "#89dceb");
  if (names.length) await label(names.length === 1 ? "SIGNATURE\nCARD" : "SIGNATURE\nCARDS", 725, 524, 22, 185, 68, "#cba6f7", true);
  for (const [index, name] of names.entries()) {
    const left = 932 + 111 * index;
    const source = thumbnails[index];
    if (source) {
      try {
        const input = await sharp(source, { limitInputPixels: 20_000_000 }).resize(96, 134).png().toBuffer();
        overlays.push({ input, left, top: 480 });
        continue;
      } catch { /* Retain the selected name if the card cannot be decoded. */ }
    }
    await label(cleanText(name, 32), left, 498, 18, 100, 110, "#ffffff", true);
  }
  return sharp({ create: { width: 1200, height: 630, channels: 3, background: "#19192f" } }).composite(overlays).png().toBuffer();
}

export function spotlightHtml(deck: PublicDeck, appOrigin: string, shareOrigin: string): string {
  const { title, author, description } = spotlightText(deck);
  const deckUrl = `${appOrigin}/decks/${deck.publicSlug}`;
  const shareUrl = `${shareOrigin}/share/decks/${deck.publicSlug}`;
  const imageUrl = `${shareUrl}/image.png?v=${spotlightRevision(deck)}`;
  const secret = secretDeckChampion(deck.decklist);
  const heading = `${title} · ${secret ? `${secret} · ` : ""}${author}`;
  const alt = `${title} — ${secret ? `a ${secret} deck` : "a deck"} by ${author}. ${signatureNames(deck).join(" · ")} Fan of Insight.`;
  const meta = (attribute: string, name: string, value: string) => `<meta ${attribute}="${name}" content="${escapeHtml(value)}">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(heading)} · Fan of Insight</title>
${meta("name", "robots", "noindex,follow")}
${meta("name", "description", description)}
<link rel="canonical" href="${escapeHtml(deckUrl)}">
${meta("property", "og:type", "website")}
${meta("property", "og:site_name", "Fan of Insight")}
${meta("property", "og:url", shareUrl)}
${meta("property", "og:title", heading)}
${meta("property", "og:description", description)}
${meta("property", "og:image", imageUrl)}
${meta("property", "og:image:type", "image/png")}
${meta("property", "og:image:width", "1200")}
${meta("property", "og:image:height", "630")}
${meta("property", "og:image:alt", alt)}
${meta("name", "twitter:card", "summary_large_image")}
${meta("name", "twitter:title", heading)}
${meta("name", "twitter:description", description)}
${meta("name", "twitter:image", imageUrl)}
${meta("name", "twitter:image:alt", alt)}
<style>html{color-scheme:dark light}body{margin:0;background:light-dark(#eff1f5,#11111b);color:light-dark(#4c4f69,#cdd6f4);font:16px/1.5 system-ui,sans-serif}main{max-width:720px;margin:48px auto;padding:20px}img{display:block;width:100%;height:auto;border-radius:20px;background:#1e1e2e}h1{font-size:clamp(24px,5vw,36px);line-height:1.2;overflow-wrap:anywhere;margin-bottom:8px}p{overflow-wrap:anywhere}small{color:light-dark(#6c6f85,#a6adc8)}a{display:inline-flex;min-height:48px;align-items:center;box-sizing:border-box;padding:12px 20px;border-radius:10px;background:light-dark(#1e66f5,#89b4fa);color:light-dark(#fff,#11111b);text-decoration:none;font-weight:600}a:focus-visible{outline:3px solid light-dark(#8839ef,#cba6f7);outline-offset:4px}@media(max-width:480px){main{margin:12px auto;padding:16px}}</style>
</head><body><main><img src="${escapeHtml(imageUrl)}" width="1200" height="630" alt="${escapeHtml(alt)}"><h1>${escapeHtml(title)}</h1><small>${secret ? `${escapeHtml(secret)} deck · ` : ""}A deck by ${escapeHtml(author)}</small><p>${escapeHtml(description)}</p><a href="${escapeHtml(deckUrl)}">Open deck</a></main></body></html>`;
}
