import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { publishedAssetPath } from "../shared/src/publishedAsset.ts";

// Copy from the source directory explicitly. public/data is a development symlink.
export function copyPagesAssets(root: string, output: string) {
  const publicDir = join(root, "public");
  for (const name of readdirSync(publicDir)) {
    if (name !== "data") cpSync(join(publicDir, name), join(output, name), { recursive: true, dereference: true });
  }
  function publish(path: string) {
    mkdirSync(join(output, path), { recursive: true });
    const source = join(root, "..", path);
    for (const entry of readdirSync(source, { withFileTypes: true })) {
      const url = path + "/" + entry.name;
      if (entry.isDirectory()) {
        publish(url);
        continue;
      }
      const target = publishedAssetPath(url);
      const bytes = readFileSync(join(source, entry.name));
      writeFileSync(join(output, target), target === url ? bytes : gzipSync(bytes));
    }
  }
  publish("/data");
}
