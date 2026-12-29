import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { discoveryCss, renderDiscoveryPage } from "./build-discovery-pages.mjs";
import { escapeHtml as escape } from "./discovery-social-image.mjs";

const root = new URL("../app/dist/", import.meta.url);
const data = new URL("rewind-data/", root);
const read = async key => JSON.parse(await readFile(new URL(key + ".json", data), "utf8"));
const { names, years, portraits } = await read("index");
const shell = (await readFile(new URL("index.html", root), "utf8"))
  // The 404 redirect targets the homepage, never a generated recap.
  .replace(/<script>\s*\/\/ Counterpart to public\/404\.html[\s\S]*?<\/script>/, "");
await writeFile(new URL("rewind.css", root), discoveryCss);
const backgrounds = new Map();
async function background(file) {
  const source = file ? new URL(file, data) : new URL("media/products/PRD/banner.jpg", root);
  const art = await sharp(fileURLToPath(source))
    .resize(306, 330, { position: "top" }).png().toBuffer();
  const svg = Buffer.from(`<svg width="600" height="315" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="shade">
        <stop stop-color="#091524"/><stop offset=".49" stop-color="#102335"/>
        <stop offset=".57" stop-color="#102335" stop-opacity=".78"/>
        <stop offset=".69" stop-color="#102335" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="veil" x2="0" y2="1">
        <stop offset=".56" stop-color="#071321" stop-opacity="0"/>
        <stop offset="1" stop-color="#071321" stop-opacity=".94"/>
      </linearGradient>
      <path id="star" d="M0 -9L2 -2L8 0L2 2L0 9L-2 2L-8 0L-2 -2Z"/>
    </defs>
    <image x="294" y="-15" width="306" height="330" href="data:image/png;base64,${art.toString("base64")}"/>
    <rect width="600" height="315" fill="url(#shade)"/>
    <rect width="600" height="315" fill="url(#veil)"/>
    <g fill="none" stroke="#f1d598" stroke-opacity=".75">
      <path d="M26 9H574L591 26V289L574 306H26L9 289V26Z"/>
      <path d="M9 42L42 9M558 9L591 42M591 273L558 306M42 306L9 273"/>
      <path d="M34 180H284M34 253H284M110 197V237M199 197V237" opacity=".5"/>
    </g>
    <g fill="#ffdc95"><path d="M34 47L45 39V55ZM45 47L56 39V55Z"/>
      <use href="#star" x="159" y="180"/><use href="#star" x="159" y="253"/>
    </g>
    </svg>`);
  return sharp(svg).removeAlpha().raw().toBuffer();
}
function line(value, y, size, color = "#fff") {
  const chars = Array.from(value);
  const text = chars.length > 34 ? chars.slice(0,33).join("") + "…" : value;
  const width = Array.from(text).reduce((n,c) => n + (/[^\x00-\x7f]|[MW]/.test(c) ? 1 : .69), 0);
  return `<text x="32" y="${y}" fill="${color}" font-size="${Math.min(size, 292 / width)}">${escape(text)}</text>`;
}
async function publish(year, id, r, judgePage = false) {
  const judge = judgePage || !r.events ? r.judging : undefined;
  const route = `rewind/${year}/${id}/` + (judgePage ? "judge/" : "");
  const name = names[id];
  const champ = judge ? undefined : r.champion?.[0];
  const file = champ ? portraits[champ] : undefined;
  const url = `https://fanofin.site/${route}`;
  const title = `${name} · Grand Archive ${judge ? "Judge " : ""}Rewind ${year}`;
  const record = `${r.w}W  ${r.l}L  ${r.d}D`;
  const events = r.events + (r.events === 1 ? " event" : " events");
  const description = judge
    ? `${judge.events} judged · ${judge.entries} entries · ${judge.days} days`
    : [r.badges[0], champ, events, record, r.judging && r.judging.events + " judged"].filter(Boolean).join(" · ");
  const meta = { url, title, description, image: url + "preview.jpg", imageWidth: 400,
    imageHeight: 210, imageAlt: title + " · " + description };
  const html = renderDiscoveryPage(shell, meta, `<p>${escape(description)}</p>`, {
    noindex: true, stylesheet: "/rewind.css",
  });
  if (!backgrounds.has(file)) backgrounds.set(file, background(file));
  const bg = await backgrounds.get(file);
  const total = r.w + r.l + r.d;
  const stats = judge ? [[judge.events,"JUDGED"],[judge.entries,"ENTRIES"],[judge.days,"DAYS"]] : [[r.events,"EVENTS"],[r.w,"WINS"],[total ? Math.round(100*r.w/total)+"%" : "—","WIN RATE"]];
  const text = Buffer.from(`<svg width="600" height="315" xmlns="http://www.w3.org/2000/svg">
    <g font-family="DejaVu Sans, sans-serif" font-weight="bold">
      <text x="65" y="52" font-size="14" letter-spacing="2" fill="#ffe1a4">REWIND ${year}</text>
      <g font-family="DejaVu Serif, serif">${line(name, 113, 39, "#fff6e3")}</g>
      ${line(judge ? "The Judge" : "The " + r.badges[0], 149, 21, "#f7d495")}
      ${stats.map(([value,label],i) => `<g text-anchor="middle" transform="translate(${[70,154,245][i]} 0)">
        <text y="217" font-size="25" fill="#fff6e3">${value}</text>
        <text y="236" font-size="10" letter-spacing="1" fill="#f7d495">${label}</text></g>`).join("")}
      <text x="34" y="283" font-size="12" letter-spacing="2" fill="#ccdae7">FAN OF INSIGHT</text>
      <text x="561" y="282" text-anchor="end" font-size="18" fill="#fff6e3">${escape(champ || "Grand Archive")}</text>
    </g></svg>`);
  const dir = new URL(route, root);
  await mkdir(dir, {recursive:true});
  // Sharp resizes before compositing. Render first so text and art scale together.
  const { data: pixels, info } = await sharp(bg, { raw: { width: 600, height: 315, channels: 3 } })
    .composite([{ input: text }]).raw().toBuffer({ resolveWithObject: true });
  await Promise.all([
    writeFile(new URL("index.html", dir), html),
    sharp(pixels, { raw: info }).resize(400)
      .jpeg({quality:35, mozjpeg:true}).toFile(fileURLToPath(new URL("preview.jpg",dir))),
  ]);
  if (!judgePage && r.judging) await publish(year, id, r, true);
}
for (const [year, ids] of Object.entries(years)) {
  for (const shard of new Set(ids.map(id => id % 64))) {
    const rows = Object.entries(await read(year + "-" + shard));
    for (let i = 0; i < rows.length; i += 6)
      await Promise.all(rows.slice(i,i+6).map(([id,r]) => publish(year,id,r)));
  }
  console.log("Rewind social pages",year,ids.length);
}
