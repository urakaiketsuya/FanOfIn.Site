import assert from "node:assert/strict";
import test from "node:test";
import type { Card, CardTagLookup, TagProposal } from "@gatcg/shared";
import { groupReviewTargets, opposingChanges, reviewPreview } from "../src/features/cards/tagReview";
import { missingSubjects } from "../src/features/cards/artworkQueue";

const lookup: CardTagLookup = {
  aliases: new Map([["fortress", "Castle"]]),
  cards: new Map([["c", new Set(["Castle", "Sword", "Mill"])]]),
  editions: new Map([["a", new Set(["Sword", "Mill"])], ["b", new Set(["Castle"])], ["c", new Set(["Mill"])]]),
};
const target = { cardUuid: "c", editionUuid: "a" };
const row: TagProposal = { id: "p", targets: [target], action: "add", tag: "Fortress", status: "pending", createdAt: "", reviewedAt: null, reason: "" };

test("review uses exact printing, merged aliases and card-wide gameplay scope", () => {
  assert.deepEqual(reviewPreview([row], target, lookup), { current: ["Sword"], proposed: ["Sword", "Castle"], unchanged: false });
  assert.equal(reviewPreview([row], { ...target, editionUuid: "b" }, lookup).unchanged, true);
  assert.deepEqual(reviewPreview([{ ...row, action: "remove", tag: "Mill" }], { ...target, editionUuid: null }, lookup),
    { current: ["Mill"], proposed: [], unchanged: false });
  assert.deepEqual([...lookup.editions.get("a")!], ["Sword", "Mill"]);
});

test("opposing changes are blocked for the same resolved tag and printing only", () => {
  const remove = { ...row, tag: "Castle", action: "remove" as const };
  assert.ok(opposingChanges([row, remove], lookup));
  assert.ok(!opposingChanges([row, { ...remove, targets: [{ ...target, editionUuid: "b" }] }], lookup));
});

test("missing subject hints require an exact published name and other art tags on that printing", () => {
  const card = { uuid: "c", name: "Fortress, Ancient Keep", editions: ["a", "b", "c", "d"].map(uuid => ({ uuid, image: "art" })) } as Card;
  const cards = [card, { ...card, name: "Fortress Guard" }, { ...card, uuid: "preview:test" }];
  assert.deepEqual(missingSubjects(cards, lookup, [{ name: "Castle" }]), [{ card, edition: card.editions[0], subject: "Castle" }]);
  assert.deepEqual(missingSubjects(cards, lookup, []), []);
});

test("bulk preview combines all edits to one printing without affecting other printings", () => {
  const groups = groupReviewTargets([row, { ...row, id: "2", action: "remove", tag: "Sword",
    targets: [target, { ...target, editionUuid: "b" }] }]);
  assert.equal(groups.length, 2);
  assert.deepEqual(reviewPreview(groups[0].changes, target, lookup).proposed, ["Castle"]);
  assert.equal(groups[1].changes.length, 1);
});
