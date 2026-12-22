import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { renderDiscoveryPage } from "./build-discovery-pages.mjs";
import { escapeHtml as escape } from "./discovery-social-image.mjs";

const root = new URL("../app/dist/", import.meta.url);
const data = new URL("rewind-data/", root);
const read = async key => JSON.parse(await readFile(new URL(key + ".json", data), "utf8"));
const { names, years, portraits } = await read("index");
const shell = (await readFile(new URL("index.html", root), "utf8"))
  .replace("</head>", '<meta name="robots" content="noindex"></head>');
const backgrounds = new Map();
async function background(file) {
  const source = file ? new URL(file, data) : new URL("media/products/PRD/banner.jpg", root);
  const art = await sharp(fileURLToPath(source))
    .resize(280, 315, { position: "top" }).png().toBuffer();
  const svg = Buffer.from(`<svg width="600" height="315" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="shade"><stop stop-color="#101c2b"/><stop offset=".54" stop-color="#19354a"/>
      <stop offset=".73" stop-color="#19354a" stop-opacity="0"/></linearGradient></defs>
   <image x="320" width="280" height="315" href="data:image/png;base64,${art.toString("base64")}"/>
    <rect width="600" height="315" fill="url(#shade)"/>
    <rect x="9" y="9" width="582" height="297" rx="11" fill="none" stroke="#e6c588"/>
    <path d="M32 206H330" stroke="#d7bd8d"/>
    </svg>`);
  return sharp(svg).removeAlpha().raw().toBuffer();
}
function line(value, y, size, color = "#fff") {
  const chars = Array.from(value);
  const text = chars.length > 34 ? chars.slice(0,33).join("") + "…" : value;
  const width = Array.from(text).reduce((n,c) => n + (/[^\x00-\x7f]|[MW]/.test(c) ? 1 : .69), 0);
  return `<text x="32" y="${y}" fill="${color}" font-size="${Math.min(size, 310 / width)}">${escape(text)}</text>`;
}
async function publish(year, id, r) {
  const name = names[id];
  const champ = r.champion?.[0];
  const file = champ ? portraits[champ] : undefined;
  const url = `https://fanofin.site/rewind/${year}/${id}/`;
  const title = `${name} · Grand Archive Rewind ${year}`;
  const record = `${r.w}W  ${r.l}L  ${r.d}D`;
  const events = r.events + (r.events === 1 ? " event" : " events");
  const description = [r.badges[0], champ, events, record].filter(Boolean).join(" · ");
  const meta = { url, title, description, image: url + "preview.jpg", imageWidth: 600,
    imageHeight: 315, imageAlt: title + " · " + description };
  const html = renderDiscoveryPage(shell, meta, `<p>${escape(description)}</p>`);
  if (!backgrounds.has(file)) backgrounds.set(file, background(file));
  const bg = await backgrounds.get(file);
  const text = Buffer.from(`<svg width="600" height="315" xmlns="http://www.w3.org/2000/svg">
    <g font-family="DejaVu Sans, sans-serif" font-weight="bold">
    ${line("FAN OF INSIGHT   /   " + year, 49, 14, "#efd398")}
    ${line(name, 108, 38)}
    ${line("The " + r.badges[0], 146, 22, "#efd398")}
    ${line(champ || "Grand Archive", 184, 19)}
    ${line(events + "  ·  " + record, 247, 19)}
    ${line("GRAND ARCHIVE   /   REWIND", 283, 12, "#bfd8ec")}
    </g></svg>`);
  const dir = new URL(`rewind/${year}/${id}/`, root);
  await mkdir(dir, {recursive:true});
  await Promise.all([
    writeFile(new URL("index.html", dir), html),
    sharp(bg, {raw:{width:600,height:315,channels:3}}).composite([{input:text}])
      .jpeg({quality:58}).toFile(fileURLToPath(new URL("preview.jpg",dir))),
  ]);
}
for (const [year, ids] of Object.entries(years)) {
  for (const shard of new Set(ids.map(id => id % 64))) {
    const rows = Object.entries(await read(year + "-" + shard));
    for (let i = 0; i < rows.length; i += 6)
      await Promise.all(rows.slice(i,i+6).map(([id,r]) => publish(year,id,r)));
  }
  console.log("Rewind social pages",year,ids.length);
}
