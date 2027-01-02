import assert from "node:assert/strict";
import test from "node:test";
import { beatriceMemory, opponentBoard, play, start, type CardId, type Turn } from "../src/features/learn-to-play/practiceTurn";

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

const wake = advance(advance(select(select(select(announced, "prelate"), "charm"), "vestal")));
const reveal = advance(wake);

test("Beatrice pays from her own memory, levels, recollects two and draws separately", () => {
  assert.equal(wake.phase, "wake");
  assert.equal(reveal.phase, "reveal");
  assert.equal(advance(reveal), reveal);
  assert.equal(play(reveal, { type: "level", index: 3 }), reveal);
  for (const index of beatriceMemory.keys()) {
    const paid = play(reveal, { type: "level", index });
    assert.equal(paid.opponentBanishment, index);
    assert.equal(play(paid, { type: "level", index }), paid);
    const leveled = advance(paid);
    const recollected = advance(leveled);
    const drawn = advance(recollected);
    const steps = [wake, reveal, paid, leveled, recollected, drawn];
    assert.deepEqual(steps.map(turn => {
      assert.deepEqual(turn.memory, wake.memory);
      assert.deepEqual(turn.hand, wake.hand);
      const board = opponentBoard(turn.phase);
      assert.ok(board.retainer);
      return [turn.phase, board.leveled, board.hand, board.memory, turn.opponentBanishment];
    }), [
      ["wake", false, 3, 3, undefined],
      ["reveal", false, 3, 3, undefined],
      ["paid", false, 3, 2, index],
      ["leveled", true, 3, 2, index],
      ["recollected", true, 5, 0, index],
      ["drawn", true, 6, 0, index],
    ]);
    assert.equal(advance(drawn).phase, "level");
  }
});

const beatricePaid = play(reveal, { type: "level", index: 1 });
const second = advance(advance(advance(advance(beatricePaid))));
const casellaReveal = advance(second);

test("Casella pays before entering, places aria, recollects and draws separately", () => {
  assert.equal(second.phase, "level");
  assert.equal(casellaReveal.phase, "casellaReveal");
  assert.equal(advance(casellaReveal), casellaReveal);
  assert.equal(play(casellaReveal, { type: "level", index: 3 }), casellaReveal);
  for (const [index, card] of second.memory.entries()) {
    const paid = play(casellaReveal, { type: "level", index });
    const entered = advance(paid);
    const aria = advance(entered);
    const returned = advance(aria);
    const drawn = advance(returned);
    const remaining = second.memory.filter(id => id !== card);
    assert.equal(play(paid, { type: "level", index }), paid);
    for (const turn of [paid, entered, aria, returned, drawn]) {
      assert.equal(turn.banished, card);
      assert.equal(turn.opponentBanishment, second.opponentBanishment);
      assert.deepEqual(opponentBoard(turn.phase), opponentBoard(second.phase));
    }
    assert.deepEqual([paid, entered, aria, returned, drawn].map(turn =>
      [turn.phase, turn.aria, turn.hand, turn.memory]), [
      ["casellaPaid", 0, second.hand, remaining],
      ["casellaEntered", 0, second.hand, remaining],
      ["casellaAria", 2, second.hand, remaining],
      ["casellaRecollected", 2, [...second.hand, ...remaining], []],
      ["play", 2, [...second.hand, ...remaining, "melody"], []],
    ]);
  }
});

test("each banishment outcome and Melody payment conserves the other cards", () => {
  for (const [index, banished] of second.memory.entries()) {
    const payment = play(casellaReveal, { type: "level", index });
    const main = advance(advance(advance(advance(payment))));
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
        assert.deepEqual(done, { phase: "done", hand: [...paid.hand, a, b, "draw"], memory: [], aria: 2, banished, opponentBanishment: 1 });
        assert.deepEqual(play(done, { type: "restart" }), start);
      }
    }
  }
});
