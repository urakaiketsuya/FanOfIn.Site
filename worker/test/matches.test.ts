import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import handler from "../src/index";
import { matchSubmissionV1Schema } from "../src/match-schema";
import type { Env } from "../src/storage";
import fixture from "./fixtures/match-submission-v1.json";
const worker = (exports as unknown as { default: Fetcher }).default;
const db = (env as unknown as Env).MATCH_DB;
function payload(id: string) { return { ...structuredClone(fixture), submissionId: id, source: { matchId: id } }; }
function request(body: unknown, key = "a".repeat(32)) {
  return new Request("https://worker.test/v1/grand-archive/matches", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
describe("match and deck ingestion", () => {
  it("attributes GAO and Clarent using credentials and rejects source spoofing", async () => {
    const config = { MATCH_DB: db, INGESTION_API_KEY: "legacy", MATCH_INGESTION_KEYS: JSON.stringify({ gao: "a".repeat(32), clarent: "b".repeat(32) }) };
    for (const [sourceId, key] of [["gao", "a"], ["clarent", "b"]]) {
      const m = { ...payload("source-attribution"), source: { id: sourceId, matchId: "source-attribution" } };
      const response = await handler.fetch(request(m, key.repeat(32)), config);
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({ sourceId, outcome: "created" });
      expect((await handler.fetch(request(payload("source-attribution"), key.repeat(32)), config)).status).toBe(200);
    }
    const rows = await db.prepare("SELECT source_id, card_id_namespace FROM submitted_matches WHERE submission_id = 'source-attribution' ORDER BY source_id").all();
    expect(rows.results).toEqual([{ source_id: "clarent", card_id_namespace: null }, { source_id: "gao", card_id_namespace: "card-uuid" }]);
    const spoof = { ...payload("spoof"), source: { id: "clarent", matchId: "spoof" } };
    expect((await handler.fetch(request(spoof), config)).status).toBe(422);
    expect(await db.prepare("SELECT id FROM submitted_matches WHERE submission_id='spoof'").first()).toBeNull();
  });
  it("stores snapshots and results; normalizes order on retry; isolates sources", async () => {
    const m = payload("stored");
    expect((await worker.fetch(request(m))).status).toBe(201);
    const decks = await db.prepare("SELECT * FROM submitted_match_decks d JOIN submitted_matches m ON m.id=d.match_id WHERE m.submission_id='stored'").all();
    expect(decks.results).toHaveLength(2);
    expect(JSON.parse(decks.results[0].sections_json as string)).toEqual(m.players[0].deck.sections);
    m.players.reverse();
    m.players.forEach(p => p.deck.sections.main.reverse());
    expect((await worker.fetch(request(m))).status).toBe(200);
    expect((await worker.fetch(request(m, "b".repeat(32)))).status).toBe(201);
    m.games[0].turns++;
    expect((await worker.fetch(request(m))).status).toBe(409);
    m.submissionId = "new-id-same-match";
    expect((await worker.fetch(request(m))).status).toBe(409);
  });
  it("handles simultaneous identical and conflicting writes", async () => {
    const m = payload("race");
    expect((await Promise.all([worker.fetch(request(m)), worker.fetch(request(m))])).map(r => r.status).sort()).toEqual([200, 201]);
    const a = payload("race-conflict"), b = payload("race-conflict");
    b.games[0].turns++;
    expect((await Promise.all([worker.fetch(request(a)), worker.fetch(request(b))])).map(r => r.status).sort()).toEqual([201, 409]);
  });
  it("rolls back all rows on a child failure, then permits a retry", async () => {
    await db.exec("CREATE TRIGGER fail_match_game BEFORE INSERT ON submitted_match_games BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    try {
      expect((await worker.fetch(request(payload("rollback")))).status).toBe(500);
      expect(await db.prepare("SELECT id FROM submitted_matches WHERE submission_id='rollback'").first()).toBeNull();
    } finally { await db.exec("DROP TRIGGER fail_match_game"); }
    expect((await worker.fetch(request(payload("rollback")))).status).toBe(201);
  });
  it("fails closed for absent, malformed, duplicate, and legacy credentials", async () => {
    expect((await worker.fetch(request(fixture, "worker-test-key"))).status).toBe(401);
    for (const config of [undefined, "bad-json", "{}", JSON.stringify({ a: "a".repeat(32), b: "a".repeat(32) })]) {
      expect((await handler.fetch(request(fixture), { MATCH_DB: db, INGESTION_API_KEY: "legacy", MATCH_INGESTION_KEYS: config })).status).toBe(401);
    }
  });
  it("rejects malformed bodies and unsupported fields without persistence", async () => {
    const bad = payload("invalid");
    bad.result.wins["1"] = 0;
    expect((await worker.fetch(request(bad))).status).toBe(422);
    expect(await db.prepare("SELECT id FROM submitted_matches WHERE submission_id='invalid'").first()).toBeNull();
    const malformed = request(fixture); 
    expect((await worker.fetch(new Request(malformed, { body: "{" }))).status).toBe(400);
    expect((await worker.fetch(new Request(request(fixture), { body: " ".repeat(1048577) }))).status).toBe(413);
    expect((await worker.fetch(new Request(request(fixture), { headers: { Authorization: `Bearer ${"a".repeat(32)}`, "Content-Type": "text/plain" } }))).status).toBe(400);
  });
  it("rejects empty GAO submissions and deduplicates simultaneous anonymous retries", async () => {
    expect((await worker.fetch(request({}, "b".repeat(32)))).status).toBe(422);
    for (const empty of [{}, { source: {} }, { players: [{}] }, { schemaVersion: 1, source: { id: "gao" } }]) {
      expect((await worker.fetch(request(empty))).status).toBe(422);
    }
    const body = { matchType: "playtest" };
    const responses = await Promise.all([worker.fetch(request(body)), worker.fetch(request(body))]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 201]);
    const bodies = await Promise.all(responses.map(response => response.json() as Promise<{ submissionId: string }>));
    expect(bodies[0].submissionId).toBe(bodies[1].submissionId);
    const stored = await db.prepare("SELECT payload_json, card_id_namespace FROM partial_match_submissions WHERE submission_id = ?")
      .bind(bodies[0].submissionId).first();
    expect(JSON.parse(String(stored?.payload_json))).toEqual(body);
    expect(stored?.card_id_namespace).toBe("card-uuid");
  });

  it("stores supplied GAO fields, validates them, and keeps match IDs unique across both storage paths", async () => {
    const partial = { source: { matchId: "partial-first" }, players: [{ deck: { sections: { main: [{ cardId: "example-card" }] } } }], result: { wins: { "1": 1 } } };
    const created = await worker.fetch(request(partial));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ sourceId: "gao", submissionId: "partial-first" });
    expect((await worker.fetch(request({ ...partial, source: { ...partial.source, id: "gao" } }))).status).toBe(200);
    expect((await worker.fetch(request({ ...partial, format: "standard" }))).status).toBe(409);
    expect((await worker.fetch(request(payload("partial-first")))).status).toBe(409);
    expect((await worker.fetch(request({ ...partial, format: "unknown" }))).status).toBe(422);
    expect((await worker.fetch(request({ source: { id: "clarent" } }))).status).toBe(422);
    expect((await worker.fetch(request(payload("complete-first")))).status).toBe(201);
    expect((await worker.fetch(request({ source: { matchId: "complete-first" } }))).status).toBe(409);

    const outcomes = await Promise.all([
      worker.fetch(request(payload("partial-complete-race"))),
      worker.fetch(request({ source: { matchId: "partial-complete-race" } })),
    ]);
    expect(outcomes.map(response => response.status).sort()).toEqual([201, 409]);
  });

  it("permits retry after a partial submission write fails", async () => {
    const partial = { submissionId: "partial-rollback" };
    await db.exec("CREATE TRIGGER fail_partial_match BEFORE INSERT ON partial_match_submissions BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    try {
      expect((await worker.fetch(request(partial))).status).toBe(500);
      expect(await db.prepare("SELECT submission_id FROM partial_match_submissions WHERE submission_id = 'partial-rollback'").first()).toBeNull();
    } finally { await db.exec("DROP TRIGGER fail_partial_match"); }
    expect((await worker.fetch(request(partial))).status).toBe(201);
  });

  it("validates series, deck lines, seats, URLs, and dates", () => {
    const mutate: Array<(m: any) => void> = [
      m => m.players[1].seat = 1,
      m => m.players[0].deck.sections.main[0].quantity = 0,
      m => m.players[0].deck.sections.main.push(m.players[0].deck.sections.main[0]),
      m => m.players[0].deck.url = "javascript:alert(1)",
      m => m.players[0].deck.sections.material = [],
      m => m.games[0].gameNumber = 2,
      m => m.games[0].winnerSeat = null,
      m => m.result.winnerSeat = 2,
      m => m.bestOf = 3,
      m => { m.startedAt = "2026-11-18T20:00:00Z"; m.completedAt = "2026-11-18T19:00:00Z"; },
      m => m.source.application = "spoof",
    ];
    for (const change of mutate) { const m = structuredClone(fixture); change(m); expect(matchSubmissionV1Schema.safeParse(m).success).toBe(false); }
    const draw = structuredClone(fixture) as any;
    draw.games[0].outcome = draw.result.outcome = "draw";
    draw.games[0].winnerSeat = draw.result.winnerSeat = null;
    draw.result.wins["1"] = 0;
    expect(matchSubmissionV1Schema.safeParse(draw).success).toBe(true);
    const bo3 = structuredClone(fixture) as any;
    bo3.bestOf = 3; bo3.games.push({ ...bo3.games[0], gameNumber: 2 }); bo3.result.wins["1"] = 2;
    expect(matchSubmissionV1Schema.safeParse(bo3).success).toBe(true);
    bo3.games.push({ ...bo3.games[0], gameNumber: 3 }); bo3.result.wins["1"] = 3;
    expect(matchSubmissionV1Schema.safeParse(bo3).success).toBe(false);
  });
});

it("publishes isolated source aggregates with only known metric denominators", async () => {
  await db.prepare("DELETE FROM submitted_matches").run();
  const config = { MATCH_DB: db, INGESTION_API_KEY: "legacy", MATCH_INGESTION_KEYS: JSON.stringify({ gao: "a".repeat(32), clarent: "b".repeat(32) }) };
  const gao = payload("source-summary-gao");
  const clarent = payload("source-summary-clarent");
  clarent.games[0].turns = 20;
  clarent.games[0].firstPlayerSeat = 1;
  await handler.fetch(request(gao), config);
  await handler.fetch(request(clarent, "b".repeat(32)), config);
  const unknown = payload("source-summary-unknown") as any;
  delete unknown.games[0].turns;
  delete unknown.games[0].firstPlayerSeat;
  await handler.fetch(request(unknown), config);
  const response = await handler.fetch(new Request("https://worker.test/v1/grand-archive/analytics/summary"), config);
  const summary = await response.json() as any;
  expect(summary.games).toBe(0);
  expect(summary.matchSources).toEqual([
    { sourceId: "gao", standardCards: {}, championAnalysis: { classified: 0, multiple: 0, unresolved: 4, champions: [] }, deckCards: [], matches: 2, draws: 0, decks: 4, games: 2, gamesWithTurns: 1, avgTurns: 8, firstPlayer: { games: 1, wins: 0, winRate: 0 } },
    { sourceId: "clarent", standardCards: {}, championAnalysis: { classified: 0, multiple: 0, unresolved: 2, champions: [] }, deckCards: [], matches: 1, draws: 0, decks: 2, games: 1, gamesWithTurns: 1, avgTurns: 20, firstPlayer: { games: 1, wins: 1, winRate: 1 } },
  ]);
  expect(JSON.stringify(summary)).not.toContain("source-summary-gao");
  expect(JSON.stringify(summary)).not.toContain("example-card");
});

it("counts each seat once across sections and gates cards by distinct source matches", async () => {
  for (let i = 0; i < 5; i++) {
    const match = payload(`cards-${i}`);
    match.players[0].deck.sections.main.push({ cardId: "XigkNI4cqd", quantity: 2 });
    for (const player of match.players) {
      player.deck.sections.material.push({ cardId: "XigkNI4cqd", quantity: 1 });
      player.deck.sections.sideboard.push({ cardId: "side-only", quantity: 1 } as never);
      if (i < 4) player.deck.sections.main.push({ cardId: "rare", quantity: 1 });
    }
    expect((await worker.fetch(request(match))).status).toBe(201);
  }
  const response = await worker.fetch("https://worker.test/v1/grand-archive/analytics/summary");
  const { matchSources } = await response.json() as any;
  expect(matchSources[0].deckCards).toContainEqual({ cardId: "XigkNI4cqd", matches: 5, decks: 10, wins: 5 });
  expect(JSON.stringify(matchSources)).not.toMatch(/side-only|rare/);
  expect(matchSources[1].deckCards).toEqual([]);
});

it("publishes registered Standard match outcomes from both simulators", async () => {
  const config = { MATCH_DB: db, INGESTION_API_KEY: "legacy", MATCH_INGESTION_KEYS: JSON.stringify({ gao: "a".repeat(32), clarent: "b".repeat(32) }) };
  for (const key of ["a", "b"]) for (let i = 0; i < 10; i++) {
    const m = payload("match-outcomes-" + i);
    const line = (cardId: string) => ({ cardId, quantity: 1 });
    m.players[0].deck.sections.main = [line(i < 5 ? "pn9gQjV3Rb" : "XLrHaYV9VB")];
    m.players[0].deck.sections.material = [line("tafqldAGRF"), line("zdIhSL5RhK"), line("6ILtLfjQEe")];
    m.players[1].deck.sections.main = [line("XigkNI4cqd")];
    m.players[1].deck.sections.material = [line("TJTeWcZnsQ")];
    expect((await handler.fetch(request(m, key.repeat(32)), config)).status).toBe(201);
  }
  const response = await handler.fetch(new Request("https://worker.test/v1/grand-archive/analytics/summary"), config);
  const summary = await response.json() as import("../../shared/src/simulator-types").SimulatorSummary;
  expect(summary.matchSources).toHaveLength(2);
  for (const source of summary.matchSources!) {
    expect(source.standardCards?.pn9gQjV3Rb).toEqual({ matches: 5, wins: 5, draws: 0, mirrors: 0 });
    expect(source.championAnalysis?.champions.find(row => row.name === "Rai")?.standardBySpirit?.[0])
      .toMatchObject({ matches: 10, spirit: "Spirit of Water" });
  }
});

it("keeps historical retries untyped and publishes only new GAO evidence for a colliding ID", async () => {
  await db.prepare("DELETE FROM submitted_matches").run();
  for (const kind of ["historical", "typed"]) for (let i = 0; i < 5; i++) {
    const m = payload(`namespace-${kind}-${i}`);
    const line = (cardId: string) => ({ cardId, quantity: 1 });
    m.players[0].deck.sections.main = [line("1k2jb8mau1")];
    m.players[0].deck.sections.material = [line("tafqldAGRF"), line("zdIhSL5RhK")];
    m.players[1].deck.sections.main = [line("XigkNI4cqd")];
    m.players[1].deck.sections.material = [line("TJTeWcZnsQ")];
    expect((await worker.fetch(request(m))).status).toBe(201);
    if (kind === "historical") {
      await db.prepare("UPDATE submitted_matches SET card_id_namespace = NULL WHERE submission_id = ?").bind(m.submissionId).run();
    }
    expect((await worker.fetch(request(m))).status).toBe(200);
    const stored = await db.prepare("SELECT card_id_namespace FROM submitted_matches WHERE submission_id = ?").bind(m.submissionId).first();
    expect(stored?.card_id_namespace).toBe(kind === "typed" ? "card-uuid" : null);
  }
  const response = await worker.fetch("https://worker.test/v1/grand-archive/analytics/summary");
  const summary = await response.json() as import("../../shared/src/simulator-types").SimulatorSummary;
  const source = summary.matchSources?.find(entry => entry.sourceId === "gao");
  expect(source?.deckCards?.find(row => row.cardId === "1k2jb8mau1")).toEqual({
    cardId: "1k2jb8mau1", decks: 5, matches: 5, wins: 5,
  });
  expect(source?.standardCards?.["1k2jb8mau1"]).toEqual({ matches: 5, wins: 5, draws: 0, mirrors: 0 });
  expect(source?.standardCards?.i59eamoov0).toBeUndefined();
  expect(source?.championAnalysis).toMatchObject({ classified: 20, multiple: 0, unresolved: 0 });
  expect(source?.championAnalysis?.champions.find(champion => champion.name === "Rai"))
    .toMatchObject({ matches: 10, cards: expect.arrayContaining([{ cardId: "1k2jb8mau1", matches: 5, wins: 5, draws: 0, quantities: [{ copies: 1, matches: 5, wins: 5, draws: 0 }] }]) });
});
