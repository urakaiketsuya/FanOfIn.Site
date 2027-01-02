import assert from "node:assert/strict";
import test from "node:test";
import { opponentBoard, play, start, type CardId, type Turn } from "../src/features/learn-to-play/practiceTurn";

const select = (turn: Turn, id: CardId) => play(turn, { type: "select", id });
const advance = (turn: Turn) => play(turn, { type: "advance" });
const dealt = advance(start);
const opening = [advance(dealt)];
for (let step = 1; step < 6; step++) opening.push(advance(opening[step - 1]));
const first = advance(opening[5]);
const announced = select(first, "fan");

test("both Spirits draw seven, then the second player draws for turn", () => {
  assert.equal(start.hand.length, 0);
  assert.equal(opponentBoard(start.phase).hand, 0);
  assert.equal(dealt.hand.length, 7);
  assert.equal(opponentBoard(dealt.phase).hand, 7);
  assert.equal(first.hand.length, 8);
  assert.deepEqual(opponentBoard(first.phase), { hand: 3, memory: 3, leveled: false, retainer: true, onStack: false, bot: false, damage: 0 });
});

test("Beatrice moves one card at a time without changing the player’s opening hand", () => {
  const boards = opening.map(turn => {
    assert.deepEqual(turn.hand, dealt.hand);
    assert.deepEqual(turn.memory, []);
    const { hand, memory, onStack, retainer } = opponentBoard(turn.phase);
    assert.equal(hand + memory + Number(onStack) + Number(retainer), 7);
    return [hand, memory, onStack, retainer];
  });
  assert.deepEqual(boards, [
    [7, 0, false, false],
    [6, 0, true, false],
    [5, 1, true, false],
    [4, 2, true, false],
    [3, 3, true, false],
    [3, 3, false, true],
  ]);
});

test("payments are reversible and require distinct cards", () => {
  assert.equal(select(start, "prelate"), start);
  assert.deepEqual(new Set(play(announced, { type: "undo" }).hand), new Set(first.hand));
  const one = select(announced, "finale");
  assert.equal(advance(one), one);
  assert.equal(select(one, "finale"), one);
  const two = select(one, "prelate");
  assert.equal(advance(two), two);
  assert.deepEqual(play(two, { type: "undo" }).memory, one.memory);
  const three = select(two, "discharge");
  assert.equal(select(three, "charm"), three);
  const paid = advance(three);
  assert.equal(play(paid, { type: "undo" }), paid);
});

test("each banishment outcome and Melody payment conserves the other cards", () => {
  const level = advance(advance(select(select(select(announced, "prelate"), "charm"), "vestal")));
  assert.equal(level.phase, "level");
  assert.equal(play(level, { type: "level", index: 3 }), level);
  for (const [index, banished] of level.memory.entries()) {
    const main = advance(play(level, { type: "level", index }));
    assert.equal(main.banished, banished);
    assert.equal(main.hand.length, 7);
    assert.ok(!main.hand.includes(banished));
    const melody = select(main, "melody");
    for (const a of melody.hand) {
      const one = select(melody, a);
      assert.equal(advance(one), one);
      for (const b of one.hand) {
        const paid = advance(select(one, b));
        assert.deepEqual(paid.memory, [a, b]);
        assert.equal(paid.hand.length, 4);
        const attack = advance(paid);
        assert.deepEqual(attack.memory, [a, b, "draw"]);
        const end = advance(attack);
        assert.equal(opponentBoard(end.phase).damage, 4);
        const opponent = advance(end);
        assert.deepEqual(opponentBoard(opponent.phase), { bot: true, retainer: true, onStack: false, leveled: true, hand: 4, memory: 3, damage: 4 });
        const done = advance(advance(opponent));
        assert.deepEqual(done, { phase: "done", hand: [...paid.hand, a, b, "draw"], memory: [], banished });
        assert.deepEqual(play(done, { type: "restart" }), start);
      }
    }
  }
});
