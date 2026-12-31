import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MANIFEST_ENTRIES } from '../pipeline/src/manifest.js';
import { decodeCardLines, SECRET_CHAMPIONS, secretDeckChampion, shortHash, type ArchetypeCluster, type DeckDetailData, type SecretChampionAnalysis, type DeckCardIndexData, type ReferenceAnalysis } from '@gatcg/shared';
const root = new URL('../data/', import.meta.url);
const read = async (file: string) => JSON.parse(await readFile(new URL(file, root), 'utf8'));
const manifest = await read('manifest.json');
for (const { key, file } of MANIFEST_ENTRIES) {
  const artifact = await read(file);
  assert.equal(manifest[key], artifact.generatedAt, `Manifest generation mismatch: ${key}`);
  assert.ok(Number.isFinite(Date.parse(artifact.generatedAt)), `Invalid generation: ${key}`);
}
const checkedChampions = new Set<string>();
// Every selectable champion must resolve a population, even before its first event.
for (const file of ['card-catalog.json', 'reference/card-spoilers-2026-11-01.json']) {
  const catalog = await read(file);
  for (const card of catalog.cards as { name: string; types: string[]; subtypes: string[] }[]) {
    if (!card.types.includes('CHAMPION') || card.subtypes.includes('SPIRIT')) continue;
    const hash = shortHash(card.name.split(',')[0].trim());
    if (checkedChampions.has(hash)) continue;
    checkedChampions.add(hash);
    const partition = await read(`analysis/champion-decks/${hash}.json`);
    assert.equal(manifest[`champion-decks-${hash}`], partition.generatedAt, `Missing champion generation: ${card.name}`);
    assert.ok(Array.isArray(partition.cards.decks) && Array.isArray(partition.popularity.entries), `Invalid champion population: ${card.name}`);
  }
}
const index: DeckCardIndexData = await read('analysis/deck-card-index.json');
const decks = new Set(index.decks.map(deck => deck.deckId));
const secretAnalysis: SecretChampionAnalysis = await read('analysis/secret-champions.json');
const qualifyingIds = new Set<string>();
for (const champion of Object.keys(SECRET_CHAMPIONS)) {
  const hash = shortHash(champion);
  const partition: DeckDetailData = await read(`analysis/champion-decks/${hash}.json`);
  assert.equal(manifest[`champion-decks-${hash}`], partition.generatedAt);
  assert.equal(secretAnalysis.archetypes.find(row => row.signature === champion)?.deckCount ?? 0, partition.popularity.entries.length);
  const ids = new Set(partition.popularity.entries.map(row => row.deckId));
  assert.equal(ids.size, partition.cards.decks.length);
  for (const deck of partition.cards.decks) {
    assert.ok(decks.has(deck.deckId) && ids.has(deck.deckId) && !qualifyingIds.has(deck.deckId), `Invalid Secret Champion membership: ${deck.deckId}`);
    qualifyingIds.add(deck.deckId);
    assert.equal(secretDeckChampion({
      main: decodeCardLines(deck.main, partition.cards.cardNames).map(({ name: card, quantity }) => ({ card, quantity })),
      material: decodeCardLines(deck.material, partition.cards.cardNames).map(({ name: card, quantity }) => ({ card, quantity })),
    }), champion);
  }
}
const taxonomy = await read('analysis/archetype-taxonomy.json');
const audit = await read('analysis/build-membership-audit.json');
assert.equal(audit.generatedAt, taxonomy.generatedAt, 'Stale build membership audit');
assert.ok(['clear', 'review'].includes(audit.status) && audit.errors?.length === 0, 'Invalid build membership audit');
const builds = new Map<string, ArchetypeCluster>(taxonomy.clusters.map((build: ArchetypeCluster) => [build.id, build]));
assert.equal(builds.size, taxonomy.clusters.length, 'Duplicate concrete build IDs');
for (const build of builds.values()) {
  assert.equal(new Set(build.deckIds).size, build.deckIds.length, `Duplicate build membership: ${build.id}`);
  assert.equal(build.deckCount, build.deckIds.length, `Incorrect build count: ${build.id}`);
  for (const id of build.deckIds) assert.ok(decks.has(id), `Missing build deck: ${id}`);
}
for (const name of ['reference-archetypes', 'curated-strategies']) {
  const raw = await readFile(new URL(`analysis/${name}.json`, root), 'utf8');
  const data: ReferenceAnalysis = JSON.parse(raw);
  assert.ok(raw.slice(0, 200).includes(data.generatedAt), `${name}: manifest reader needs generatedAt in first 200 bytes`);
  assert.equal(data.population, decks.size, `${name}: stale deck population`);
  assert.equal(new Set(data.definitions.map(d => d.id)).size, data.definitions.length, `${name}: duplicate definitions`);
  assert.equal(data.evidence.length, data.definitions.length, `${name}: missing evidence`);
  for (const evidence of data.evidence) {
    assert.ok(data.definitions.some(d => d.id === evidence.id), `${name}: unknown evidence definition`);
    const members = new Set(evidence.deckIds);
    assert.equal(members.size, evidence.deckIds.length, `${name}: duplicate membership`);
    for (const id of members) assert.ok(decks.has(id), `${name}: missing deck ${id}`);
    for (const overlap of evidence.builds) {
      const build = builds.get(overlap.id);
      assert.ok(build, `Missing concrete build ${overlap.id}`);
      assert.equal(overlap.total, build.deckIds.length, `Stale build size ${overlap.id}`);
      assert.equal(overlap.matched, build.deckIds.filter(id => members.has(id)).length, `Incorrect intersection ${overlap.id}`);
    }
  }
}
console.log(`Published artifacts verified: ${builds.size} concrete builds, ${decks.size} unique decks.`);
