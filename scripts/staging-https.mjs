// Private, guest-only static preview. Never forward requests to the local development Worker.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createReadStream, rmSync } from "node:fs";
import { mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:https";
import { networkInterfaces, tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";

const host = process.argv[2];
const network = Object.values(networkInterfaces()).flat().find(n => n.address === host && n.family === "IPv4");
if (!network || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
  throw new Error("Supply this Mac's private Wi-Fi IPv4 address");
}
const number = ip => ip.split(".").reduce((n, part) => n * 256 + Number(part), 0);
const onNetwork = ip => ((number(ip) ^ number(host)) & number(network.netmask)) === 0;
const authority = host + ":4443";
const root = await realpath("node_modules/.cache/fanofin-stage");
const sw = await readFile(join(root, "sw.js"), "utf8");
const config = JSON.parse(sw.split("\n")[0].slice("const config = ".length, -1));
const shell = new Set([...config.assets, "/manifest.webmanifest"]);
const paired = new Set();
const code = randomBytes(12).toString("hex");
const session = "__Host-stage=" + randomBytes(32).toString("hex");
const folder = await mkdtemp(join(tmpdir(), "fanofin-phones-"));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
const ssl = (...args) => execFileSync("openssl", args, { cwd: folder, stdio: ["ignore", "pipe", "pipe"] });

async function certificates() {
  try {
    ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-sha256",
      "-subj", "/CN=Fan of Insight temporary staging", "-keyout", "ca.key", "-out", "stage.crt",
      "-addext", "basicConstraints=critical,CA:TRUE,pathlen:0", "-addext", "keyUsage=critical,keyCertSign,cRLSign",
      "-addext", "nameConstraints=critical,permitted;IP:" + host + "/255.255.255.255,permitted;DNS:staging.invalid");
    ssl("req", "-new", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=staging.invalid", "-keyout", "server.key", "-out", "server.csr");
    await writeFile(join(folder, "extensions"), [
      "subjectAltName=IP:" + host, "basicConstraints=critical,CA:FALSE",
      "keyUsage=critical,digitalSignature,keyEncipherment", "extendedKeyUsage=serverAuth",
    ].join("\n"));
    ssl("x509", "-req", "-in", "server.csr", "-CA", "stage.crt", "-CAkey", "ca.key", "-CAcreateserial",
      "-days", "1", "-sha256", "-extfile", "extensions", "-out", "server.crt");
    ssl("verify", "-CAfile", "stage.crt", "-verify_ip", host, "server.crt");
    return { key: await readFile(join(folder, "server.key")), cert: await readFile(join(folder, "server.crt")) };
  } finally {
    for (const name of ["ca.key", "server.key", "server.csr", "extensions", "stage.srl"]) {
      await rm(join(folder, name), { force: true });
    }
  }
}

const types = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".avif": "image/avif", ".woff2": "font/woff2", ".bin": "application/octet-stream",
};
async function serve(req, res) {
  const end = status => res.writeHead(status).end();
  const ip = req.socket.remoteAddress;
  if (!onNetwork(ip) || req.headers.host !== authority || !req.url.startsWith("/")) return end(403);
  // Test-only cookie on an isolated browser context simulates transport failure
  // for WebKit, where Playwright offline mode also disables worker navigation.
  if (req.headers.cookie?.split("; ").includes("__Host-stage-disconnect=1")) return req.socket.destroy();
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'");
  const path = decodeURIComponent(new URL(req.url, "https://" + authority).pathname);
  if (path === "/_pair" && req.method === "POST") {
    if (req.headers.origin !== "https://" + authority) return end(403);
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 128) return end(413);
    }
    if (new URLSearchParams(body).get("code") !== code) return end(403);
    paired.add(ip);
    res.setHeader("Set-Cookie", session + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=28800");
    return res.writeHead(303, { Location: "/" }).end();
  }
  if (!["GET", "HEAD"].includes(req.method)) return end(405);
  if (/^\/(?:api|v1|_stage)(?:\/|$)/.test(path)) {
    if (path === "/api/v1/auth/session" && req.headers.cookie?.split("; ").includes(session)) {
      return res.writeHead(200, { "Content-Type": "application/json" }).end('{"user":null}');
    }
    return end(403);
  }
  // The production worker explicitly omits cookies when precaching hashed shell files.
  const publicShell = paired.has(ip) && (shell.has(path) || path === "/apple-touch-icon.png" ||
    /^\/icons\/[\w-]+\.png$/.test(path) || /^\/images\/spoilers\/[\w.-]+\.(webp|png|jpe?g)$/.test(path));
  if (!publicShell && !req.headers.cookie?.split("; ").includes(session)) {
    if (!req.headers.accept?.includes("text/html")) return end(403);
    return res.writeHead(401, { "Content-Type": types[".html"] }).end(`<!doctype html>
      <meta name="viewport" content="width=device-width, initial-scale=1"><title>Private staging</title>
      <style>body{color:#eee;background:#1e1e2e;margin:12vh auto;padding:1rem;max-width:26rem;font:18px system-ui}
      input,button{display:block;box-sizing:border-box;width:100%;min-height:52px;border-radius:12px;padding:12px;font:inherit;margin:12px 0}
      button{background:#89b4fa;color:#181825;border:none;font-weight:600}</style>
      <h1>Private staging</h1><form method="post" action="/_pair"><label>Pairing code
      <input type="password" name="code" autocomplete="off" required></label><button>Open preview</button></form>`);
  }
  const page = req.headers.accept?.includes("text/html") && !extname(path);
  const file = await realpath(resolve(root, page ? "index.html" : "." + path));
  if (!file.startsWith(root + sep) || !Object.hasOwn(types, extname(file))) return end(404);
  const info = await stat(file);
  if (!info.isFile()) return end(404);
  if (path.startsWith("/images/spoilers/")) res.setHeader("Cache-Control", "public, max-age=3600");
  res.writeHead(200, { "Content-Type": types[extname(file)], "Content-Length": info.size });
  if (req.method === "HEAD") return res.end();
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

const server = createServer(await certificates(), (req, res) => {
  serve(req, res).catch(() => res.writeHead(404).end());
});
await writeFile(join(folder, "pairing.txt"), code + "\n", { mode: 0o600 });
server.listen(4443, host, () => console.log("https://" + authority, folder, config.version));
function stop() {
  server.close();
  server.closeAllConnections();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
setTimeout(stop, 8 * 3600_000).unref();
