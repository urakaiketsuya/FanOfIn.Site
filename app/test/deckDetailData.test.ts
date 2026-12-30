import assert from 'node:assert/strict';
import test from 'node:test';
import {buildDeckDetailPartitions,decodeCardLines,deckDetailPartition,shortHash,type DeckCardIndexData,type DeckPopularityIndexData} from '@gatcg/shared';

test('deck partitions preserve sideboards and group identical identities including previously unhashed decks',()=>{
 const cards: DeckCardIndexData={generatedAt:'2026-09-01',cardNames:['A','B','Side'],decks:[
  {deckId:'1:1',main:[[0,4]],material:[[1,1]],sideboard:[[2,2]]},
  {deckId:'2:1',main:[[0,4]],material:[[1,1]],sideboard:[]},
 ]};
 const popularity={generatedAt:'2026-09-02',entries:cards.decks.map(deck=>({deckId:deck.deckId,deckHash:null}))} as DeckPopularityIndexData;
 const hash=shortHash('A:4|B:1');
 const partition=buildDeckDetailPartitions(cards,popularity).get(deckDetailPartition(hash))!;
 assert.equal(partition.generatedAt,'2026-09-02');
 assert.deepEqual(partition.popularity.entries.map(row=>row.deckHash),[hash,hash]);
 assert.deepEqual(decodeCardLines(partition.cards.decks[0].sideboard,partition.cards.cardNames),[{name:'Side',quantity:2}]);
 assert.deepEqual(partition.cards.decks[1].sideboard,[]);
});

test('secret champion partitions classify qualifying main decks without altering registered champion partitions', () => {
  const cards: DeckCardIndexData = {
    generatedAt: '2026-12-06',
    cardNames: ['Lu Bu, Indomitable Titan', 'Diao Chan, Enchantress', 'Triskit, Guidance Angel', 'Other'],
    decks: [
      { deckId: '1:1', main: [[0, 1], [2, 1]], material: [[1, 1]], sideboard: [] },
      { deckId: '1:2', main: [[0, 1]], material: [[3, 1]], sideboard: [] },
      { deckId: '1:3', main: [[3, 1]], material: [[1, 1]], sideboard: [[0, 1], [2, 1]] },
      { deckId: '1:4', main: [[2, 1]], material: [[3, 1]], sideboard: [] },
      { deckId: '1:5', main: [[0, 0]], material: [[1, 1]], sideboard: [] },
    ],
  };
  const popularity = {
    generatedAt: cards.generatedAt,
    entries: cards.decks.map(({ deckId }) => ({ deckId, championName: 'Registered', deckHash: null })),
  } as DeckPopularityIndexData;
  const secret = buildDeckDetailPartitions(cards, popularity, 'secret-champion');
  assert.deepEqual(secret.get(shortHash('Lu Bu'))?.popularity.entries.map(row => row.deckId), ['1:1']);
  assert.deepEqual(secret.get(shortHash('Triskit'))?.popularity.entries.map(row => row.deckId), ['1:4']);
  const regular = buildDeckDetailPartitions(cards, popularity, 'champion').get(shortHash('Registered'))!;
  assert.equal(regular.popularity.entries.length, cards.decks.length);
  assert.equal(secret.get(shortHash('Lu Bu'))?.popularity.entries[0].deckHash, regular.popularity.entries[0].deckHash);
});
