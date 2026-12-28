// Run from app with node --import tsx benchmarks/catalog-payload.ts.
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { encodeCatalog, decodeCatalog } from "../src/lib/sync/catalogPayload";

const original = readFileSync(new URL("../../data/card-catalog.json", import.meta.url), "utf8");
const packed = encodeCatalog(JSON.parse(original));
const samples: number[][] = [[], []];
const inputs = [
  { name: "original", json: original, decode: () => JSON.parse(original) },
  { name: "packed", json: packed, decode: () => decodeCatalog(packed) },
];

// Alternate order, discarding two warmups per format. Includes cooperative yields, excludes I/O and compression.
for (let run = 0; run < 11; run++) {
  for (const index of run % 2 ? [1, 0] : [0, 1]) {
    const start = performance.now();
    const catalog = await inputs[index].decode();
    const elapsed = performance.now() - start;
    if (!catalog.cards.length) throw new Error("Empty catalog");
    if (run >= 2) samples[index].push(elapsed);
  }
}
inputs.forEach(({ name, json }, index) => {
  const times = samples[index].sort((a, b) => a - b);
  console.log(name, {
    bytes: Buffer.byteLength(json),
    gzipBytes: gzipSync(json, { level: 9 }).length,
    medianMs: times[4].toFixed(1),
    rangeMs: [times[0].toFixed(1), times[8].toFixed(1)],
  });
});
