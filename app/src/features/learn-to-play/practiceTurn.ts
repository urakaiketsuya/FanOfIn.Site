import { examples } from "./cards";

export const cards = {
  fan: examples.ally,
  prelate: { name: "Dielectric Prelate", slug: "dielectric-prelate" },
  finale: { name: "Final Refrain", slug: "final-refrain" },
  discharge: { name: "Electrostatic Discharge", slug: "electrostatic-discharge" },
  charm: { name: "ChannelTech Charm S", slug: "channeltech-charm-s" },
  refutation: { name: "Stifling Refutation", slug: "stifling-refutation" },
  vestal: { name: "Tailwind Vestal", slug: "tailwind-vestal" },
  secondCharm: { name: "ChannelTech Charm S", slug: "channeltech-charm-s" },
  melody: examples.action,
  draw: examples.ally,
};
export type CardId = keyof typeof cards;
const openingHand: CardId[] = ["fan", "prelate", "finale", "discharge", "charm", "refutation", "vestal"];
type Phase = "spirits" | "dealt" | "firstTurn" | "ally" | "allyPay" | "pass" | "level" | "return" |
  "play" | "reserve" | "resolve" | "attack" | "end" | "opponent" | "recollect" | "done";
export interface Turn {
  phase: Phase;
  hand: CardId[];
  memory: CardId[];
  banished?: CardId;
}
export const start: Turn = { phase: "spirits", hand: [], memory: [] };
type Move = { type: "select"; id: CardId } | { type: "undo" | "advance" | "restart" } | { type: "level"; index: number };

export function reserveCost(phase: Phase) {
  return phase === "allyPay" ? 3 : phase === "reserve" ? 2 : 0;
}

export function play(turn: Turn, move: Move): Turn {
  const { phase, hand, memory } = turn;
  const cost = reserveCost(phase);
  if (move.type === "restart") return start;
  if (move.type === "level") {
    if (phase !== "level" || !memory[move.index]) return turn;
    return { ...turn, phase: "return", banished: memory[move.index], memory: memory.filter((_, i) => i !== move.index) };
  }
  if (move.type === "select") {
    if (!hand.includes(move.id)) return turn;
    const remaining = hand.filter(id => id !== move.id);
    if (phase === "ally" && move.id === "fan") return { ...turn, phase: "allyPay", hand: remaining };
    if (phase === "play" && move.id === "melody") return { ...turn, phase: "reserve", hand: remaining };
    if (memory.length < cost) return { ...turn, hand: remaining, memory: [...memory, move.id] };
    return turn;
  }
  if (move.type === "undo") {
    if (!cost) return turn;
    const ally = phase === "allyPay";
    const id = memory.at(-1);
    if (!id) return { ...turn, phase: ally ? "ally" : "play", hand: [...hand, ally ? "fan" : "melody"] };
    return { ...turn, hand: [...hand, id], memory: memory.slice(0, -1) };
  }
  switch (phase) {
    case "spirits": return { ...turn, phase: "dealt", hand: openingHand };
    case "dealt": return { ...turn, phase: "firstTurn" };
    case "firstTurn": return { ...turn, phase: "ally", hand: [...hand, "secondCharm"] };
    case "allyPay": return memory.length === cost ? { ...turn, phase: "pass" } : turn;
    case "pass": return { ...turn, phase: "level" };
    case "return": return { ...turn, phase: "play", hand: [...hand, ...memory, "melody"], memory: [] };
    case "reserve": return memory.length === cost ? { ...turn, phase: "resolve" } : turn;
    case "resolve": return { ...turn, phase: "attack", memory: [...memory, "draw"] };
    case "attack": return { ...turn, phase: "end" };
    case "end": return { ...turn, phase: "opponent" };
    case "opponent": return { ...turn, phase: "recollect" };
    case "recollect": return { ...turn, phase: "done", hand: [...hand, ...memory], memory: [] };
    default: return turn;
  }
}

export function opponentBoard(phase: Phase) {
  const retainer = phase !== "spirits" && phase !== "dealt";
  const leveled = retainer && !["firstTurn", "ally", "allyPay", "pass"].includes(phase);
  const bot = ["opponent", "recollect", "done"].includes(phase);
  // Retainer costs three. Leveling banishes one, then two return and one is drawn.
  // The following turn adds a draw before Simple Bot costs two and draws into memory.
  const hand = !retainer ? (phase === "spirits" ? 0 : 7) : !leveled ? 3 : bot ? 4 : 6;
  return { bot, retainer, leveled, hand, memory: (retainer && !leveled) || bot ? 3 : 0, damage: phase === "end" || bot ? 4 : 0 };
}
