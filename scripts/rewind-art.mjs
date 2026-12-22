import sharp from "sharp";
import { bundledCardArt } from "./discovery-social-image.mjs";
import { fileURLToPath } from "node:url";

// Crop only the illustration inside the standard printed champion frame.
export async function buildPortraits(catalog, output) {
  const dirs = ["match-social", "discovery-social", "artist-social", "social"]
    .map(dir => fileURLToPath(new URL("./assets/" + dir, import.meta.url)));
  const portraits = Object.create(null);
  const spoilers = {
    Casella: "casella-sky-s-cantatrice.webp",
    Beatrice: "beatrice-master-directive.webp",
  };
  const champions = catalog.filter(c => c.level && c.types.includes("CHAMPION"))
    .sort((a, b) => b.level - a.level);
  for (const c of champions) {
    const name = c.name.split(",")[0].trim();
    if (portraits[name]) continue;
    const art = await bundledCardArt(c, dirs) ?? (Object.hasOwn(spoilers, name)
      ? fileURLToPath(new URL("../app/public/images/spoilers/" + spoilers[name], import.meta.url))
      : null);
    if (!art) continue;
    const img = sharp(art);
    const { width, height } = await img.metadata();
    const file = "portrait-" + c.slug + ".webp";
    await img.extract({
      left: Math.round(width * .135), top: Math.round(height * .112),
      width: Math.floor(width * .78), height: Math.floor(height * .52),
    }).webp({ quality: 96 }).toFile(fileURLToPath(new URL(file, output)));
    portraits[name] = file;
  }
  return portraits;
}
