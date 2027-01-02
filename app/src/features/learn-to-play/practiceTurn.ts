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
const retainerPayments = ["announce", "reserveOne", "reserveTwo", "reserveThree"] as const;
export const beatriceMemory = [
  { name: "Hiemal Droid", slug: "hiemal-droid" },
  { name: "Hypothermic Biroid", slug: "hypothermic-biroid" },
  { name: "Modular Armaton", slug: "modular-armaton" },
] as const;

const secondTurn = {
  wake: { hand: 3, memory: 3, leveled: false },
  reveal: { hand: 3, memory: 3, leveled: false },
  paid: { hand: 3, memory: 2, leveled: false },
  leveled: { hand: 3, memory: 2, leveled: true },
  recollected: { hand: 5, memory: 0, leveled: true },
  drawn: { hand: 6, memory: 0, leveled: true },
};

export function isSecondTurn(phase: Phase): phase is keyof typeof secondTurn {
  return phase in secondTurn;
}

export type AttackTarget = "beatrice" | "retainer";
const combatPhases = ["attack", "declared", "retaliation", "end"] as const;
type Phase = keyof typeof secondTurn | "roll" | "order" | "spirits" | "dealt" | "firstTurn" | typeof retainerPayments[number] | "entered" | "ally" | "allyPay" | "pass" | "level" |
  "casellaReveal" | "casellaPaid" | "casellaEntered" | "casellaAria" | "casellaRecollected" |
  "play" | "reserve" | "resolve" | "sing" | "songs" | "chromatic" | "premiere" | "protect" | typeof combatPhases[number] | "opponent" | "recollect" | "done";
export interface Turn {
  phase: Phase;
  hand: CardId[];
  memory: CardId[];
  aria: 0 | 2;
  banished?: CardId;
  opponentBanishment?: number;
  target?: AttackTarget;
}
export const start: Turn = { phase: "roll", hand: [], memory: [], aria: 0 };
type Move = { type: "attack"; target: AttackTarget } | { type: "retryCombat" } | { type: "chooseChromatic" | "payAria" } | { type: "select"; id: CardId } | { type: "undo" | "advance" | "restart" } | { type: "level"; index: number };

export function reserveCost(phase: Phase) {
  return phase === "allyPay" ? 3 : phase === "reserve" ? 2 : 0;
}

export function play(turn: Turn, move: Move): Turn {
  const { phase, hand, memory } = turn;
  const cost = reserveCost(phase);
  if (move.type === "restart") return start;
  if (move.type === "attack") {
    return phase === "attack" ? { ...turn, phase: "declared", target: move.target } : turn;
  }
  if (move.type === "retryCombat") {
    if (phase !== "end") return turn;
    const reset = { ...turn };
    delete reset.target;
    return { ...reset, phase: "attack" };
  }
  if (move.type === "chooseChromatic") return phase === "songs" ? { ...turn, phase: "chromatic" } : turn;
  if (move.type === "payAria") {
    if (phase !== "chromatic" || turn.aria !== 2) return turn;
    return { ...turn, phase: "premiere", aria: 0 };
  }
  if (move.type === "level") {
    if (phase === "reveal" && beatriceMemory[move.index]) {
      return { ...turn, phase: "paid", opponentBanishment: move.index };
    }
    if (phase !== "casellaReveal" || !memory[move.index]) return turn;
    return { ...turn, phase: "casellaPaid", banished: memory[move.index], memory: memory.filter((_, i) => i !== move.index) };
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
    if (phase === "chromatic") return { ...turn, phase: "songs" };
    if (!cost) return turn;
    const ally = phase === "allyPay";
    const id = memory.at(-1);
    if (!id) return { ...turn, phase: ally ? "ally" : "play", hand: [...hand, ally ? "fan" : "melody"] };
    return { ...turn, hand: [...hand, id], memory: memory.slice(0, -1) };
  }
  switch (phase) {
    case "roll": return { ...turn, phase: "order" };
    case "order": return { ...turn, phase: "spirits" };
    case "spirits": return { ...turn, phase: "dealt", hand: openingHand };
    case "dealt": return { ...turn, phase: "firstTurn" };
    case "firstTurn": return { ...turn, phase: "announce" };
    case "announce": return { ...turn, phase: "reserveOne" };
    case "reserveOne": return { ...turn, phase: "reserveTwo" };
    case "reserveTwo": return { ...turn, phase: "reserveThree" };
    case "reserveThree": return { ...turn, phase: "entered" };
    case "entered": return { ...turn, phase: "ally", hand: [...hand, "secondCharm"] };
    case "allyPay": return memory.length === cost ? { ...turn, phase: "pass" } : turn;
    case "pass": return { ...turn, phase: "wake" };
    case "wake": return { ...turn, phase: "reveal" };
    case "paid": return { ...turn, phase: "leveled" };
    case "leveled": return { ...turn, phase: "recollected" };
    case "recollected": return { ...turn, phase: "drawn" };
    case "drawn": return { ...turn, phase: "level" };
    case "level": return { ...turn, phase: "casellaReveal" };
    case "casellaPaid": return { ...turn, phase: "casellaEntered" };
    case "casellaEntered": return { ...turn, phase: "casellaAria", aria: 2 };
    case "casellaAria": return { ...turn, phase: "casellaRecollected", hand: [...hand, ...memory], memory: [] };
    case "casellaRecollected": return { ...turn, phase: "play", hand: [...hand, "melody"] };
    case "reserve": return memory.length === cost ? { ...turn, phase: "resolve" } : turn;
    case "resolve": return { ...turn, phase: "sing", memory: [...memory, "draw"] };
    case "sing": return { ...turn, phase: "songs" };
    case "premiere": return { ...turn, phase: "protect" };
    case "protect": return { ...turn, phase: "attack" };
    case "declared": return { ...turn, phase: "retaliation" };
    case "retaliation": return { ...turn, phase: "end" };
    case "end": return { ...turn, phase: "opponent" };
    case "opponent": return { ...turn, phase: "recollect" };
    case "recollect": return { ...turn, phase: "done", hand: [...hand, ...memory], memory: [] };
    default: return turn;
  }
}

export function songBoard(phase: Phase) {
  const faceUp = ["premiere", "protect", ...combatPhases, "opponent", "recollect", "done"].includes(phase);
  const buff = faceUp && phase !== "premiere";
  const melody = ["resolve", "sing", "songs", "chromatic", "premiere", "protect", ...combatPhases].includes(phase);
  return { faceUp, buff, power: 2 + (melody ? 2 : 0) + (buff ? 1 : 0) };
}

// Both attacks resolve in one damage step. In this lesson the awake
// Retainer always chooses to retaliate when it is the defending unit.
export function combatBoard(phase: Phase, target?: AttackTarget) {
  const active = combatPhases.some(step => step === phase);
  const dealt = ["end", "opponent", "recollect", "done"].includes(phase);
  const retaliating = target === "retainer" && (phase === "retaliation" || dealt);
  const incoming = retaliating ? 2 : 0;
  const prevented = dealt ? Math.min(3, incoming) : 0;
  const damage = dealt && target ? songBoard("attack").power : 0;
  return {
    active, incoming, prevented, protection: active ? 3 - prevented : 0,
    fanRested: (active && phase !== "attack") || phase === "opponent",
    fanDamage: dealt ? incoming - prevented : 0,
    championDamage: target === "beatrice" ? damage : 0,
    defeated: target === "retainer" && damage >= 3,
  };
}

export function opponentBoard(phase: Phase, target?: AttackTarget) {
  if (isSecondTurn(phase)) {
    return { ...secondTurn[phase], retainer: true, bot: false, onStack: false, damage: 0 };
  }
  const payment = retainerPayments.findIndex(step => step === phase);
  const onStack = payment >= 0;
  const beforeDraw = phase === "roll" || phase === "order" || phase === "spirits";
  const combat = combatBoard(phase, target);
  const retainer = !onStack && !beforeDraw && phase !== "dealt" && phase !== "firstTurn";
  const leveled = retainer && !["entered", "ally", "allyPay", "pass"].includes(phase);
  const bot = ["opponent", "recollect", "done"].includes(phase);
  // Retainer costs three. Leveling banishes one, then two return and one is drawn.
  // The following turn adds a draw before Simple Bot costs two and draws into memory.
  if (onStack) return { bot, retainer, onStack, leveled, hand: 6 - payment, memory: payment, damage: 0 };
  const hand = !retainer ? (beforeDraw ? 0 : 7) : !leveled ? 3 : bot ? 4 : 6;
  return { bot, retainer: retainer && !combat.defeated, onStack, leveled, hand, memory: (retainer && !leveled) || bot ? 3 : 0, damage: combat.championDamage };
}
