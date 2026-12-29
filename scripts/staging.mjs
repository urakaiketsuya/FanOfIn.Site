import { build } from "esbuild";
import { preview } from "vite";
import { once } from "node:events";
import { readFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { withLocalD1 } from "../account-worker/test/integration/local-d1.ts";

const host = "127.0.0.1";
const port = 4193;
const origin = `http://${host}:${port}`;
const directory = resolve("node_modules/.cache/fanofin-stage");
await readFile(resolve(directory, "sw.js"));
await unlink(resolve(directory, "CNAME")).catch(error => {
  if (error.code !== "ENOENT") throw error;
});

const worker = await build({
  entryPoints: ["account-worker/src/index.ts"], bundle: true,
  format: "esm", platform: "browser", write: false,
});
const localOrigin = "http://localhost:5173";
const options = {
  name: "temporary-staging",
  bindings: {
    ALLOWED_ORIGINS: localOrigin, APP_BASE_URL: origin, ASSET_BASE_URL: origin,
    GOOGLE_CLIENT_ID: "staging.invalid", EVENT_BINDERS_ENABLED: "true",
  },
  ratelimits: Object.fromEntries(["LOGIN", "WRITE", "IMPORT"].map((key, index) => [
    key + "_RATE_LIMITER", { namespace_id: String(42001 + index), simple: { limit: [10, 60, 6][index], period: 60 } },
  ])),
  async outboundService(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" || url.origin !== origin || !url.pathname.startsWith("/data/")) {
      return new Response("Staging outbound request blocked", { status: 403 });
    }
    return fetch(url, { redirect: "error" });
  },
};

async function route(runtime, req, res, next) {
  const deny = () => res.writeHead(403).end();
  if (req.headers.host !== origin.slice(7) || !req.url.startsWith("/") ||
      (req.headers.origin && req.headers.origin !== origin)) return deny();
  const url = new URL(req.url, origin);
  if (url.origin !== origin) return deny();
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Content-Security-Policy", "connect-src 'self' https://api.gatcg.com; script-src 'self' 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  if (url.pathname === "/robots.txt") return res.end("User-agent: *\nDisallow: /\n");
  if (url.pathname === "/_stage") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Local staging</title><style>body{font:18px system-ui;margin:2rem}button,a{display:block;padding:1rem;font:inherit}</style>
      <h1>Local staging</h1><form method="post" action="/api/v1/auth/dev"><button>Use local test account</button></form>
      <a href="/">Browse as current user</a>`);
  }
  if (!url.pathname.startsWith("/api/")) return next();
  // Only the loopback proxy may translate a validated request to the Worker’s local origin.
  if (req.method !== "GET" && req.headers.origin !== origin) return deny();
  const path = url.pathname.slice(4);
  const login = path === "/v1/auth/dev";
  if (path.startsWith("/v1/auth/") && !["/v1/auth/session", "/v1/auth/logout", "/v1/auth/logout-all"].includes(path) && !login) return deny();
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const response = await runtime.dispatchFetch("http://localhost" + path + url.search, {
    method: req.method, headers: { Origin: localOrigin, Cookie: req.headers.cookie ?? "", "Content-Type": "application/json" },
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  });
  res.setHeader("Cache-Control", "no-store");
  const cookie = response.headers.get("set-cookie");
  if (cookie) res.setHeader("Set-Cookie", cookie);
  if (login && response.ok) return res.writeHead(303, { Location: "/" }).end();
  res.writeHead(response.status, { "Content-Type": "application/json" });
  res.end(Buffer.from(await response.arrayBuffer()));
}

await withLocalD1(async (_, runtime) => {
  const server = await preview({
    configFile: false, envFile: false, build: { outDir: directory },
    preview: { host, port, strictPort: true, cors: false, open: false },
    plugins: [{ name: "staging", configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => route(runtime, req, res, next).catch(next));
    } }],
  });
  const stop = () => server.httpServer.close();
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  console.log(`Temporary staging: ${origin}/_stage`);
  await once(server.httpServer, "close");
}, worker.outputFiles[0].text, options);
