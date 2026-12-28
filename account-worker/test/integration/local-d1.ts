import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare, convertV4MiniflareOptions, type V4WorkerOptions } from "miniflare";

export async function withLocalD1(
  run: (db: D1Database, runtime: Miniflare) => Promise<void>,
  profileScript?: string,
  options: Pick<V4WorkerOptions, "name" | "bindings" | "ratelimits" | "outboundService"> = {},
) {
  const directory = mkdtempSync(join(tmpdir(), "fanofin-d1-test-"));
  let runtime: Miniflare | undefined;
  try {
    execFileSync(process.execPath, ["../node_modules/wrangler/bin/wrangler.js", "d1", "migrations", "apply", "fanofin-accounts-dev", "--local", "--persist-to", directory],
      { cwd: new URL("../../", import.meta.url), env: { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(directory, "wrangler.log") }, stdio: "pipe" });
    runtime = new Miniflare(convertV4MiniflareOptions({ modules: true,
      ...(profileScript ? { name: "chicago", inspectorPort: 0, bindings: { EVENT_BINDERS_ENABLED: "true" } } : {}),
      ...options,
      script: profileScript ?? "export default { fetch() { return new Response('test'); } }", compatibilityDate: "2026-08-24",
      d1Databases: { ACCOUNT_DB: "replace-with-development-d1-id" }, resourcePersistencePath: join(directory, "v3") }));
    const db = await runtime.getD1Database("ACCOUNT_DB");
    await run(db as unknown as D1Database, runtime);
  } finally {
    await runtime?.dispose();
    rmSync(directory, { recursive: true, force: true });
  }
}
