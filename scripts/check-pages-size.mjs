import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../app/dist/", import.meta.url));
const limit = 1_000_000_000;
let files = 0;
function measure(dir) {
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const size = measure(path);
      if (dir === root) console.log(entry.name, size);
      bytes += size;
    } else if (entry.isFile()) {
      bytes += statSync(path).size;
      files++;
    } else throw new Error("Unsupported Pages entry " + path);
  }
  return bytes;
}
const total = measure(root);
console.log(`Pages site: ${total} bytes across ${files} files, ${limit - total} bytes remaining`);
if (total >= limit) throw new Error("GitHub Pages site must be under 1 GB");
