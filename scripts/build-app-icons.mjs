// Run with node scripts/build-app-icons.mjs after changing the brand or manifest.
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const assets = new URL("../app/public/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.webmanifest", assets), "utf8"));
const logo = await readFile(new URL("media/brand/fanofinsightlogo.svg", assets));
await mkdir(new URL("icons/", assets), { recursive: true });

for (const icon of manifest.icons) {
  const size = parseInt(icon.sizes, 10);
  // Inset the maskable logo so it survives circular and rounded launcher masks.
  const width = Math.round(size * (icon.purpose === "maskable" ? 0.72 : 0.86));
  const mark = await sharp(logo, { density: 288 }).resize(width).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: manifest.background_color } })
    .composite([{ input: mark, gravity: "centre" }])
    .removeAlpha().png().toFile(fileURLToPath(new URL(icon.src.slice(1), assets)));
}
