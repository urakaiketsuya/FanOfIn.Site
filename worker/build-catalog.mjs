// Bundle just the identity fields needed by the Worker, without the full catalog or a network fetch.
import { readFileSync, writeFileSync } from "node:fs";
const { cards } = JSON.parse(readFileSync(new URL("../data/card-catalog.json", import.meta.url), "utf8"));
const rows = cards.map(({ uuid, name, slug, elements, editions, types, subtypes, effect }) => ({
  effect: subtypes.includes("SPIRIT") ? effect : null,
  uuid, name, elements, types: types.filter(t => t === "CHAMPION"), subtypes: subtypes.filter(t => t === "SPIRIT"),
  aliases: [slug, ...editions.flatMap(e => [e.uuid, e.slug])].filter(Boolean),
}));
writeFileSync(new URL("./src/gao-catalog.json", import.meta.url), JSON.stringify(rows));
