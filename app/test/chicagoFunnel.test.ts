import assert from "node:assert/strict";
import test from "node:test";
import { eligibleBrowser } from "../src/lib/chicagoFunnel";

test("Chicago skips automated, monitoring and opted-out visitors", () => {
  const eligible = (options: object, query = "") =>
    eligibleBrowser({ userAgent: "Mozilla/5.0", ...options } as Navigator, query);
  assert.equal(eligible({}), true);
  for (const options of [{ webdriver: true }, { doNotTrack: "1" }, { globalPrivacyControl: true },
    { userAgent: "Googlebot" }, { userAgent: "HeadlessChrome" }, { userAgent: "Lighthouse" }]) {
    assert.equal(eligible(options), false);
  }
  assert.equal(eligible({}, "?monitor=1"), false);
});

test("only trusted visible interactions count and reloading reuses the visitor key", async () => {
  const { readFileSync } = await import("node:fs");
  const { runInNewContext } = await import("node:vm");
  const { default: ts } = await import("typescript");
  const source = readFileSync(new URL("../src/lib/chicagoFunnel.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env.PROD", "true");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const storage = new Map<string,string>();
  const calls: string[] = [];
  const send = async (stage: string, id: string) => { calls.push(stage + id); };
  let interact!: (e: { isTrusted: boolean }) => void;
  const document = { hidden: true, addEventListener: (_: string, listener: typeof interact) => { interact = listener; }, removeEventListener() {} };
  function load() {
    const api = {} as typeof import("../src/lib/chicagoFunnel");
    runInNewContext(code, { exports: api, document, navigator: { userAgent: "Mozilla" }, location: { search: "" },
      URLSearchParams, crypto, localStorage: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) } });
    return api;
  }
  const first = load();
  first.observeChicago(false, send);
  interact({ isTrusted: true });
  document.hidden = false;
  interact({ isTrusted: false });
  assert.equal(storage.size, 0);
  interact({ isTrusted: true });
  interact({ isTrusted: true });
  const id = first.chicagoAttribution().chicagoVisit;
  assert.ok(id);
  const next = load();
  next.observeChicago(true, send);
  interact({ isTrusted: true });
  next.startChicago(send);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ["visit"+id,"visit"+id,"start"+id]);
});
