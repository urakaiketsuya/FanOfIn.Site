import { examples } from "./cards";

export const cards = {
  melody: examples.action,
  prelate: { name: "Dielectric Prelate", slug: "dielectric-prelate" },
  finale: { name: "Final Refrain", slug: "final-refrain" },
  discharge: { name: "Electrostatic Discharge", slug: "electrostatic-discharge" },
  draw: examples.ally,
};
export type CardId = keyof typeof cards;
const openingHand: CardId[] = ["melody", "prelate", "finale", "discharge"];
type Phase = "play" | "reserve" | "resolve" | "attack" | "end" | "opponent" | "recollect" | "done";
export interface Turn {
  phase: Phase;
  hand: CardId[];
  memory: CardId[];
}
export const start: Turn = { phase: "play", hand: openingHand, memory: [] };
type Move = { type: "select"; id: CardId } | { type: "undo" | "advance" | "restart" };

export function play(turn: Turn, move: Move): Turn {
  const { phase, hand, memory } = turn;
  if (move.type === "restart") return start;
  if (move.type === "select") {
    if (!hand.includes(move.id)) return turn;
    const remaining = hand.filter(id => id !== move.id);
    if (phase === "play" && move.id === "melody") return { phase: "reserve", hand: remaining, memory };
    if (phase === "reserve" && memory.length < 2) return { phase, hand: remaining, memory: [...memory, move.id] };
    return turn;
  }
  if (move.type === "undo") {
    if (phase !== "reserve") return turn;
    if (!memory.length) return start;
    const kept = memory.slice(0, -1);
    return { phase, hand: openingHand.filter(id => id !== "melody" && !kept.includes(id)), memory: kept };
  }
  switch (phase) {
    case "reserve": return memory.length === 2 ? { ...turn, phase: "resolve" } : turn;
    case "resolve": return { phase: "attack", hand, memory: [...memory, "draw"] };
    case "attack": return { ...turn, phase: "end" };
    case "end": return { ...turn, phase: "opponent" };
    case "opponent": return { ...turn, phase: "recollect" };
    case "recollect": return { phase: "done", hand: [...hand, ...memory], memory: [] };
    default: return turn;
  }
}

// Beatrice skips materialization, draws to six, plays Simple Bot and
// reserves two. At five influence its On Enter draws one into memory.
export function opponentBoard(phase: Phase) {
  const bot = phase === "opponent" || phase === "recollect" || phase === "done";
  return { bot, hand: bot ? 3 : 5, memory: bot ? 3 : 0, damage: phase === "end" || bot ? 4 : 0 };
}
