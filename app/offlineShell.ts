import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { artworkCache } from "./src/lib/artworkCache.ts";
import type { Plugin } from "vite";

// These lazy modules are reached from the shell, homepage and catalog.
// Follow their static imports only. Other feature routes stay on the network.
const roots = [
  "index.html",
  "src/components/RandomFlavorFooter.tsx",
  "src/lib/sync/cards.ts",
  "src/features/cards/CardsBrowse.tsx",
  "src/features/cards/CardDetail.tsx",
  "src/features/settings/SettingsIndex.tsx",
  "src/pages/HomeReturnDeck.tsx",
  "src/pages/HomeTournamentHighlights.tsx",
  "src/pages/HomeDamageForecast.tsx",
  "src/pages/HomeMatchRecaps.tsx",
  "src/pages/HomeDiscovery.tsx",
];

export function offlineShell(): Plugin {
  return {
    name: "offline-catalog-shell",
    apply: "build",
    enforce: "post",
    generateBundle: {
      order: "post",
      handler(_, bundle) {
        const html = bundle["index.html"];
        if (html?.type !== "asset") throw new Error("Missing offline HTML shell");
        const paths = new Set<string>();
        function visit(file: string) {
          if (paths.has(file)) return;
          const chunk = bundle[file];
          if (chunk?.type !== "chunk") throw new Error(`Missing offline dependency: ${file}`);
          paths.add(file);
          for (const css of chunk.viteMetadata?.importedCss ?? []) paths.add(css);
          for (const imported of chunk.imports) visit(imported);
        }
        for (const root of roots) {
          const entry = Object.values(bundle).find(item =>
            item.type === "chunk" && item.facadeModuleId?.endsWith("/" + root));
          if (!entry) throw new Error(`Missing offline entry: ${root}`);
          visit(entry.fileName);
        }
        // Embed the empty Vite shell before static page generation. It always
        // references this build's chunks, even during a rolling deployment.
        const shell = Buffer.from(html.source).toString().replace("<html ", "<html data-offline-shell ");
        const assets = [...paths].sort().map(file => "/" + file);
        const worker = ["./artwork-worker.js", "./offline-worker.js"]
          .map(file => readFileSync(new URL(file, import.meta.url), "utf8")).join("\n");
        const version = createHash("sha256").update(JSON.stringify([shell, assets, artworkCache, worker])).digest("hex").slice(0, 20);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `const config = ${JSON.stringify({ version, shell, assets, artworkCache })};\n${worker}`,
        });
      },
    },
  };
}
