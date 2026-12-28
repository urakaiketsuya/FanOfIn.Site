import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, gatcgApi } from "../src/lib/api/client";

test("only optional Omnidex resources accept structured client errors as data", async t => {
  let status = 404;
  const missing = { error: "No teams" };
  t.mock.method(globalThis, "fetch", async () => Response.json(missing, { status }));
  assert.deepEqual(await gatcgApi.getOmnidexTeams(42), missing);
  await assert.rejects(gatcgApi.getCard("a/b"), error =>
    error instanceof ApiError && error.status === 404 && error.url.endsWith("/cards/a%2Fb"));
  status = 503;
  await assert.rejects(gatcgApi.getOmnidexTeams(42), error =>
    error instanceof ApiError && error.status === 503 && error.url.endsWith("/events/42/teams"));
});
