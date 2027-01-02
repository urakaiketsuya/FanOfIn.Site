import assert from "node:assert/strict";
import test from "node:test";
import { opponentBoard, play, start, type CardId, type Turn } from "../src/features/learn-to-play/practiceTurn";

const select = (turn: Turn, id: CardId) => play(turn, { type: "select", id });
const advance = (turn: Turn) => play(turn, { type: "advance" });

test("payment is reversible and needs two different hand cards", () => {
  assert.equal(select(start, "prelate"), start);
  const announced = select(start, "melody");
  assert.deepEqual(play(announced, { type: "undo" }), start);
  const one = select(announced, "finale");
  assert.equal(advance(one), one);
  assert.equal(select(one, "finale"), one);
  assert.deepEqual(play(one, { type: "undo" }), announced);
  const two = select(one, "prelate");
  assert.deepEqual(play(two, { type: "undo" }), one);
  assert.equal(select(two, "discharge"), two);
  const paid = advance(two);
  assert.equal(play(paid, { type: "undo" }), paid);
});

test("every choice preserves the kept card and recollects the two payments plus the draw", () => {
  const announced = select(start, "melody");
  for (const first of announced.hand) {
    for (const second of announced.hand.filter(id => id !== first)) {
      const paid = advance(select(select(announced, first), second));
      assert.deepEqual(paid.memory, [first, second]);
      const attack = advance(paid);
      assert.deepEqual(attack.hand, announced.hand.filter(id => id !== first && id !== second));
      assert.deepEqual(attack.memory, [first, second, "draw"]);
      const end = advance(attack);
      assert.equal(end.phase, "end");
      assert.equal(opponentBoard(end.phase).damage, 4);
      const opponent = advance(end);
      assert.equal(opponent.phase, "opponent");
      assert.deepEqual(opponentBoard(opponent.phase), { bot: true, hand: 3, memory: 3, damage: 4 });
      const recollect = advance(opponent);
      assert.deepEqual(recollect.memory, attack.memory);
      const done = advance(recollect);
      assert.deepEqual(done, { phase: "done", hand: [...attack.hand, first, second, "draw"], memory: [] });
      assert.deepEqual(play(done, { type: "restart" }), start);
    }
  }
});
