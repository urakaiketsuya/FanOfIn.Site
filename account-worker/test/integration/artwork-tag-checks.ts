import assert from "node:assert/strict";
import type { AuthUser, Env } from "../../src/auth";
import { editDirectory } from "../../src/tag-directory";
import { submitArtworkTags, readDirectory, reviewTagProposals, listTagOverrides } from "../../src/card-tags";

export async function artworkTagChecks(env: Env, user: AuthUser) {
  const origin = "https://assets.example.test";
  const originalFetch = globalThis.fetch;
  const target = { cardUuid: "card-a", editionUuid: "print-a" };
  const changes = [
    { id: crypto.randomUUID(), tag: "Sword", action: "add", reason: "", targets: [target] },
    { id: crypto.randomUUID(), tag: "Castle", action: "remove", reason: "Wrong printing", targets: [target] },
  ];
  globalThis.fetch = async (input, init) => {
    if (!(input instanceof URL) || input.origin !== origin) return originalFetch(input, init);
    return Response.json(input.pathname.endsWith("card-tag-targets.json")
      ? { cards: [{ uuid: target.cardUuid, editions: [{ uuid: target.editionUuid }] }] }
      : { cards: { "card-a": [0] }, editions: { "print-a": [0] }, tags: changes.map(({ tag }) => ({ name: tag })) });
  };
  try {
    const submit = () => submitArtworkTags({ ...env, ASSET_BASE_URL: origin }, user, changes);
    const [first, retry] = await Promise.all([submit(), submit()]);
    assert.deepEqual(first, retry);
    assert.deepEqual(first.map(({ status, reviewedAt, createdAt, ...input }) => {
      assert.equal(status, "pending");
      assert.ok(Number.isFinite(Date.parse(createdAt)));
      assert.equal(reviewedAt, null);
      return input;
    }), changes);
    const stored = await env.ACCOUNT_DB.prepare("SELECT COUNT(*) AS total FROM card_tag_proposals WHERE user_id = ?").bind(user.id).first();
    assert.equal(stored?.total, 2);
    const edit = (action: string, value: string, revision = 0, tag = "Castle") =>
      editDirectory({ ...env, ASSET_BASE_URL: origin }, user, { tag, value, revision, action });
    await assert.rejects(edit("alias", "Fortress"), /Reviewer access/);
    await env.ACCOUNT_DB.prepare("INSERT INTO card_tag_reviewers(user_id) VALUES (?)").bind(user.id).run();
    await assert.rejects(edit("portrait", "print-a"), /tagged printing/);
    await assert.rejects(edit("alias", "Sword"), /distinct/);
    await assert.rejects(edit("alias", "Mill"), /distinct/);
    await assert.rejects(edit("merge", "Castle"), /distinct/);
    const result = await Promise.allSettled([edit("alias", "Fortress"), edit("alias", "Fortress")]);
    assert.equal(result.filter(r => r.status === "fulfilled").length, 1);
    await assert.rejects(edit("alias", "Fort"), /Settings changed/);
    await edit("link", "Sword", 1);
    await edit("hide", "Castle", 2, "Sword");
    assert.deepEqual((await readDirectory(env)).links, [{ tag: "Sword", other: "Castle", hidden: true }]);
    await edit("reset", "Sword", 3);
    await edit("merge", "Sword", 4);
    await edit("portrait", "print-a", 5);
    const detached = await edit("detach", "Sword", 6);
    assert.deepEqual(detached.aliases, [{ name: "Fortress", target: "Castle" }]);
    await reviewTagProposals({ ...env, ASSET_BASE_URL: origin }, user, { ids: changes.map(c => c.id), decision: "approved" });
    assert.equal((await listTagOverrides(env)).length, 2);
    await env.ACCOUNT_DB.prepare("DELETE FROM card_tag_reviewers WHERE user_id = ?").bind(user.id).run();
  } finally {
    globalThis.fetch = originalFetch;
  }
}
