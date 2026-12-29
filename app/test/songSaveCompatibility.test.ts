import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";
import * as accountSession from "../src/lib/accountSession";
import * as chicagoFunnel from "../src/lib/chicagoFunnel";

test("Song saves fail before writing to an old service, and pass through intact to a compatible service", async () => {
  let compatible = false;
  const calls: { url: string; method?: string; body?: string }[] = [];
  const exports: Record<string, any> = {};
  const source = readFileSync(new URL("../src/lib/accountApi.ts", import.meta.url), "utf8")
    .replaceAll("import.meta.env.VITE_ACCOUNT_API_URL", '"http://accounts.test"')
    .replaceAll("import.meta.env.PROD", "false");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports,
    require(id: string) {
      if (id === "./accountSession") return accountSession;
      if (id === "./chicagoFunnel") return chicagoFunnel;
      if (id === "./collectionEvents") return { publishCollectionChange() {} };
      throw new Error("Unexpected account API dependency: " + id);
    },
    fetch: async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method, body: init.body as string });
      return { ok: true, json: async () => url.endsWith("/health") ? { capabilities: compatible ? { songDeck: true } : undefined } : { id: "saved" } };
    },
  });
  const input = { title: "Songs", format: "STANDARD", decklist: { main: [], material: [], sideboard: [], song: [{ card: "Chromatic", quantity: 1 }] }, source: { provider: "manual", externalDeckId: "test", label: "Test" } };
  await assert.rejects(exports.accountApi.saveDeck(input), /Song deck saving is not available/);
  const api = exports.accountApi;
  await assert.rejects(api.createDeckVersion("a/b", input), /Song deck saving is not available/);
  await assert.rejects(api.updateDeckDecklist("a/b", input), /Song deck saving is not available/);
  assert.deepEqual(calls.map(call => call.url), Array(3).fill("http://accounts.test/health"));
  compatible = true;
  await exports.accountApi.saveDeck(input);
  assert.deepEqual(JSON.parse(calls.at(-1)!.body!).decklist.song, input.decklist.song);

  const version = { ...input, changeNote: "Keep", expectedRevision: 7, requestId: "retry" };
  const saving = api.createDeckVersion("a/b", version);
  version.changeNote = "Edited while waiting";
  await saving;
  assert.equal(JSON.parse(calls.at(-1)!.body!).changeNote, "Keep");
  await api.updateDeckDecklist("a/b", input);
  await api.restoreDeckVersion("a/b", "v/1");
  assert.deepEqual(calls.slice(3).map(({ url, method }) => [url.replace("http://accounts.test", ""), method]), [
    ["/health", undefined], ["/v1/me/decks", "POST"],
    ["/health", undefined], ["/v1/me/decks/a%2Fb/versions", "POST"],
    ["/health", undefined], ["/v1/me/decks/a%2Fb", "PATCH"],
    ["/v1/me/decks/a%2Fb/versions/v%2F1/restore", "POST"],
  ]);
  assert.equal(calls.at(-1)!.body, "{}");
});
