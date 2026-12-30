import assert from "node:assert/strict";
import test from "node:test";
import { parseFilterQuery, formatFilterQuery, personalTagKey, usesPersonalTags, type Card } from "@gatcg/shared";
import { emptyFilterState, filterCards, cardQueryError } from "../src/features/cards/filters";
import { matchingPrintings } from "../src/features/collection/collectionPrintings";

const cards = ["A","B","C"].map((uuid,i) => ({ uuid, name:uuid, elements:[i ? "WATER":"FIRE"], classes:[], types:["ACTION"], subtypes:[],
  editions:["DOA","FTC"].map(prefix=>({uuid:uuid+prefix,set:{prefix}})) })) as unknown as Card[];
const personalLookup = new Map([["A",["staple","combo piece"]],["B",["staple"]]]);
const search = (name:string) => filterCards(cards,{...emptyFilterState(),name,personalLookup}).map(c=>c.uuid);

test("personal tag filters intersect by default and support exclusion, boolean logic and ownership-independent status",()=>{
  assert.deepEqual(search('mytag:STAPLE mytag:"Combo Piece"'),["A"]);
  assert.deepEqual(search('mytag:staple -mytag:"combo piece"'),["B"]);
  assert.deepEqual(search('mytag:"Combo Piece" OR is:untagged'),["A","C"]);
  assert.deepEqual(search('is:tagged element:water'),["B"]);
  assert.deepEqual(search('NOT mytag:staple'),["C"]);
  assert.deepEqual(search('mytag:staple edition:doa'),["A","B"]);
  assert.ok(parseFilterQuery("is:foo").error);
  assert.ok(cardQueryError('NOT mytag:private'));
  assert.deepEqual(filterCards(cards,{...emptyFilterState(),name:"NOT mytag:secret"}),[]);
});
test("private tags are independent of community names and work across printings",()=>{
  const filters={...emptyFilterState(),personalLookup,myTags:new Set(["staple","control"]),tagMatchAny:true};
  assert.equal(matchingPrintings(filterCards(cards,filters),filters).flatMap(x=>x.editions).length,4);
  assert.equal(filterCards(cards,{...filters,tags:new Set(["staple"])},{cards:new Map([["B",new Set(["staple"])]]),editions:new Map()}).length,1);
  for(const tag of ['Combo Piece','日本語','ＡＢ','a"b','OR']) {
    const parsed=parseFilterQuery(formatFilterQuery("",{myTags:new Set([tag])}));
    assert.ok(usesPersonalTags(parsed));
    assert.deepEqual([...parsed.facets.myTags!],[personalTagKey(tag)]);
  }
});

test("a private lookup alone does not change the formatted search expression", () => {
  const expression = "element:fire OR element:water";
  const filters = {...emptyFilterState(),personalLookup};
  assert.equal(formatFilterQuery(expression,filters),expression);
  assert.equal(usesPersonalTags(parseFilterQuery('tag:forest OR mytag:"Trade pile"')),true);
});
