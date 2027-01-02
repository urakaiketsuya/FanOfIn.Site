import { finishBoard, isFinish, type FinishStep, type Plan } from "./finish";
import { examples } from "./cards";

const breezy = { name: "Breezy Consonance", slug: "breezy-consonance", printing: "/cards/images/zS09QNdnwc.jpg" };
export const cards = {
  fan: examples.ally,
  prelate: { name: "Dielectric Prelate", slug: "dielectric-prelate" },
  finale: { name: "Final Refrain", slug: "final-refrain" },
  discharge: { name: "Electrostatic Discharge", slug: "electrostatic-discharge" },
  charm: { name: "ChannelTech Charm S", slug: "channeltech-charm-s" },
  refutation: { name: "Stifling Refutation", slug: "stifling-refutation" },
  vestal: { name: "Tailwind Vestal", slug: "tailwind-vestal" },
  openingHarmony: breezy,
  melody: examples.action,
  // Opening Refrain draws its second copy into memory. Turn three draws the Harmony.
  draw: examples.action,
  harmony: breezy,
  encoreDraw: { name: "Enjoining Melody", slug: "enjoining-melody", printing: "/cards/images/vthNbb0pmq.jpg" },
  lastBreeze: breezy,
};
export type CardId = keyof typeof cards;
const openingHand: CardId[] = ["fan", "prelate", "finale", "discharge", "charm", "openingHarmony", "vestal"];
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
const firstCombat = ["pass", "boosted", "openingDeclared", "openingDefense", "openingDamage"] as const;
const combatPhases = ["attack", "declared", "retaliation", "end"] as const;
const droidPayments = ["droidReveal", "droidOne", "droidPaid"] as const;
const thirdTurn = ["counterattack", "counterHit", "defenderDraw", ...droidPayments, "opponent", "recollect", "returned", "thirdDraw", "intercept", "response", "responsePay", "fastResolve", "trade", "harmony", "harmonyPay", "awake", "secondAttack", "done"] as const;
export function isThirdTurn(phase: Phase) {
  return thirdTurn.some(step => step === phase);
}
type Phase = FinishStep | keyof typeof secondTurn | "roll" | "order" | "spirits" | "dealt" | "firstTurn" | typeof retainerPayments[number] | "entered" | "ally" | "allyPay" | "boostPay" | typeof firstCombat[number] | "level" |
  "casellaReveal" | "casellaPaid" | "casellaEntered" | "casellaAria" | "casellaRecollected" |
  "play" | "reserve" | "resolve" | "sing" | "songs" | "chromatic" | "premiere" | "protect" | typeof combatPhases[number] | typeof thirdTurn[number];
export interface Turn {
  phase: Phase;
  hand: CardId[];
  memory: CardId[];
  aria: 0 | 2 | 3;
  attempt?: Plan;
  banished?: CardId;
  opponentBanishment?: number;
  opening?: { boosted: boolean; target?: AttackTarget };
  target?: AttackTarget;
}
export const start: Turn = { phase: "roll", hand: [], memory: [], aria: 0 };
type Move = { type: "plan"; damage: Plan } | { type: "attack"; target: AttackTarget } | { type: "retryCombat" } | { type: "chooseChromatic" | "payAria" } | { type: "select"; id: CardId } | { type: "undo" | "advance" | "restart" } | { type: "level"; index: number };

export function reserveCost(phase: Phase) {
  if (phase === "payMelody") return 1;
  if (phase === "payHarmony") return 2;
  return phase === "allyPay" ? 3 : ["boostPay", "reserve", "responsePay", "harmonyPay"].includes(phase) ? 2 : 0;
}

export function paidCount(phase: Phase, memory: CardId[], plan?: Plan) {
  if (phase === "payHarmony") return memory.length - Number(plan === 12);
  return memory.length - (["boostPay", "harmonyPay"].includes(phase) ? 3 : 0);
}

export function suggestedReserves(phase: Phase, hand: CardId[], count: number) {
  if (phase !== "allyPay" && phase !== "boostPay") return [];
  const order: CardId[] = ["finale", "vestal", "prelate", "charm", "discharge", "refutation"];
  return order.filter(id => hand.includes(id)).slice(0, reserveCost(phase) - count);
}

export function selectableCard(phase: Phase, id: CardId, count: number) {
  if (phase === "lastMelody") return id === "encoreDraw";
  if (phase === "lastHarmony") return id === "lastBreeze";
  if (phase === "payMelody" && id === "lastBreeze") return false;
  if (phase === "pass") return id === "openingHarmony";
  if (phase === "ally") return id === "fan";
  if (phase === "play") return id === "melody";
  if (phase === "response") return id === "draw";
  if (phase === "harmony") return id === "harmony";
  return count < reserveCost(phase) && !(phase === "responsePay" && id === "harmony");
}

export function play(turn: Turn, move: Move): Turn {
  const { phase, hand, memory } = turn;
  const cost = reserveCost(phase);
  if (move.type === "restart") return start;
  if (move.type === "plan") {
    if (phase !== "findLethal") return turn;
    const plan = finalState(turn).plan;
    if (move.damage !== plan) return { ...turn, attempt: move.damage };
    return { ...turn, attempt: plan, phase: plan === 3 ? "plainReady" : plan === 7 ? "lastHarmony" : "lastMelody" };
  }
  if (move.type === "attack") {
    if (phase === "pass" || phase === "boosted") {
      return { ...turn, phase: "openingDeclared", opening: { boosted: phase === "boosted", target: move.target } };
    }
    if (turn.opening?.boosted && turn.opening.target === "retainer" && move.target === "retainer") return turn;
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
    if (!hand.includes(move.id) || !selectableCard(phase, move.id, paidCount(phase, memory, turn.attempt))) return turn;
    const remaining = hand.filter(id => id !== move.id);
    if (phase === "lastMelody") return { ...turn, phase: "payMelody", hand: remaining };
    if (phase === "lastHarmony") return { ...turn, phase: "payHarmony", hand: remaining };
    if (phase === "ally" && move.id === "fan") return { ...turn, phase: "allyPay", hand: remaining };
    if (phase === "play" && move.id === "melody") return { ...turn, phase: "reserve", hand: remaining };
    if (phase === "pass") return { ...turn, phase: "boostPay", hand: remaining };
    if (phase === "response") return { ...turn, phase: "responsePay", hand: remaining };
    if (phase === "harmony") return { ...turn, phase: "harmonyPay", hand: remaining };
    if (paidCount(phase, memory, turn.attempt) < cost) return { ...turn, hand: remaining, memory: [...memory, move.id] };
    return turn;
  }
  if (move.type === "undo") {
    if (phase === "chromatic") return { ...turn, phase: "songs" };
    if (!cost) return turn;
    const ally = phase === "allyPay";
    const id = paidCount(phase, memory, turn.attempt) ? memory.at(-1) : undefined;
    if (!id && phase === "payMelody") return { ...turn, phase: "lastMelody", hand: [...hand, "encoreDraw"] };
    if (!id && phase === "payHarmony") return { ...turn, phase: "lastHarmony", hand: [...hand, "lastBreeze"] };
    if (!id && phase === "boostPay") return { ...turn, phase: "pass", hand: [...hand, "openingHarmony"] };
    if (!id && phase === "responsePay") return { ...turn, phase: "response", hand: [...hand, "draw"] };
    if (!id && phase === "harmonyPay") return { ...turn, phase: "harmony", hand: [...hand, "harmony"] };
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
    case "entered": return { ...turn, phase: "ally", hand: [...hand, "refutation"] };
    case "allyPay": return memory.length === cost ? { ...turn, phase: "pass" } : turn;
    case "boostPay": return paidCount(phase, memory, turn.attempt) === cost ? { ...turn, phase: "boosted", opening: { boosted: true } } : turn;
    case "openingDeclared": return { ...turn, phase: "openingDefense" };
    case "openingDefense": return { ...turn, phase: "openingDamage" };
    case "openingDamage":
    case "boosted":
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
    case "end": return { ...turn, phase: turn.target === "beatrice" && !openingKill(turn.opening) ? "counterattack" : "defenderDraw" };
    case "counterattack": return { ...turn, phase: "counterHit" };
    case "defenderDraw":
    case "counterHit": return { ...turn, phase: "droidReveal" };
    case "droidReveal": return { ...turn, phase: "droidOne" };
    case "droidOne": return { ...turn, phase: "droidPaid" };
    case "droidPaid": return { ...turn, phase: "opponent" };
    case "opponent": return { ...turn, phase: "recollect" };
    case "recollect": return { ...turn, phase: "returned", hand: [...hand, ...memory], memory: [] };
    case "returned": return { ...turn, phase: "thirdDraw", hand: [...hand, "harmony"] };
    case "thirdDraw": return { ...turn, phase: "intercept" };
    case "intercept": return { ...turn, phase: "response" };
    case "responsePay": return memory.length === 2 ? { ...turn, phase: "fastResolve" } : turn;
    case "fastResolve": return { ...turn, phase: "trade", memory: [...memory, "encoreDraw"] };
    case "trade": return { ...turn, phase: "harmony" };
    case "harmonyPay": return paidCount(phase, memory, turn.attempt) === cost ? { ...turn, phase: "awake" } : turn;
    case "awake": return { ...turn, phase: "secondAttack" };
    case "secondAttack": return { ...turn, phase: "done" };
    case "done": return { ...turn, phase: "botWake" };
    case "botWake": return { ...turn, phase: "botRecollect" };
    case "botRecollect": return { ...turn, phase: "botDraw" };
    case "botDraw": return { ...turn, phase: finalState(turn).hasAlly ? "link" : "armaton" };
    case "armaton": return { ...turn, phase: "armatonOne" };
    case "armatonOne": return { ...turn, phase: "armatonTwo" };
    case "armatonTwo": return { ...turn, phase: "link" };
    case "link": return { ...turn, phase: "linkPaid" };
    case "linkPaid": return { ...turn, phase: "linked" };
    case "linked": return { ...turn, phase: "botSwing" };
    case "botSwing": return { ...turn, phase: "botHit" };
    case "botHit": return { ...turn, phase: "lastWake" };
    case "lastWake": return { ...turn, phase: "lastRecollect", hand: [...hand, ...memory], memory: [] };
    case "lastRecollect": return { ...turn, phase: "findLethal", hand: [...hand, "lastBreeze"] };
    case "payMelody": return memory.length === 1 ? { ...turn, phase: "melodyReady", aria: 3 } : turn;
    case "melodyReady": return { ...turn, phase: turn.attempt === 12 ? "melodySwing" : "winningSwing" };
    case "melodySwing": return { ...turn, phase: "lastHarmony" };
    case "payHarmony": return paidCount(phase, memory, turn.attempt) === cost ? { ...turn, phase: "boostReady" } : turn;
    case "boostReady":
    case "plainReady": return { ...turn, phase: "winningSwing" };
    case "winningSwing": return { ...turn, phase: "victory" };
    default: return turn;
  }
}

export function songBoard(phase: Phase) {
  const faceUp = isFinish(phase) || ["premiere", "protect", ...combatPhases, ...thirdTurn].includes(phase);
  const buff = faceUp && phase !== "premiere";
  const melody = ["resolve", "sing", "songs", "chromatic", "premiere", "protect", ...combatPhases, "fastResolve", "trade", "harmony", "harmonyPay", "awake", "secondAttack", "done"].includes(phase);
  const bonus = phase === "awake" || phase === "secondAttack" ? 2 : 0;
  return { faceUp, buff, power: 2 + (melody ? 2 : 0) + (buff ? 1 : 0) + bonus };
}

export function finalState(turn: Pick<Turn, "phase" | "target" | "opening">) {
  if (!isFinish(turn.phase)) throw new Error("Expected turn four");
  const previous = earlierCombat("done", turn.target, turn.opening);
  return finishBoard(turn.phase, previous.championDamage, !previous.defeated);
}

// Both attacks resolve in one damage step. In this lesson the awake
// Retainer always chooses to retaliate when it is the defending unit.
function openingKill(opening: Turn["opening"]) {
  return !!opening?.boosted && opening.target === "retainer";
}

export function combatBoard(phase: Phase, target?: AttackTarget, opening?: Turn["opening"]): ReturnType<typeof earlierCombat> {
  if (isFinish(phase)) {
    const previous = earlierCombat("done", target, opening);
    const board = finalState({ phase, target, opening });
    return { ...previous, fanDamage: 0, fanRested: board.fanRested, championDamage: board.damage,
      casellaDamage: previous.casellaDamage + (board.botHit ? 5 : 0) };
  }
  return earlierCombat(phase, target, opening);
}

function earlierCombat(phase: Phase, target?: AttackTarget, opening?: Turn["opening"]) {
  const early = firstCombat.some(step => step === phase);
  const earlyPower = opening?.boosted ? 6 : 2;
  const openingDealt = !early || phase === "openingDamage";
  const previousDamage = openingDealt && opening?.target === "beatrice" ? earlyPower : 0;
  const cleared = openingDealt && openingKill(opening);
  const earlyTrade = early && opening?.target === "retainer" && (phase === "openingDefense" || openingDealt);
  const active = combatPhases.some(step => step === phase);
  const dealt = phase === "end" || isThirdTurn(phase);
  const retaliating = target === "retainer" && (phase === "retaliation" || dealt);
  const incoming = retaliating ? 2 : 0;
  const prevented = dealt ? Math.min(3, incoming) : 0;
  const damage = dealt && target ? songBoard("attack").power : 0;
  const counter = phase === "counterattack" || phase === "counterHit";
  const droidDefeated = ["harmony", "harmonyPay", "awake", "secondAttack", "done"].includes(phase);
  return {
    counter, droidDefeated,
    casellaDamage: !cleared && target === "beatrice" && isThirdTurn(phase) && phase !== "counterattack" ? 2 : 0,
    early, earlyPower, cleared,
    active: active || early, incoming: earlyTrade ? 2 : incoming, prevented, protection: active ? 3 - prevented : 0,
    fanRested: (!!opening?.target && (early || isSecondTurn(phase))) || (active && phase !== "attack") || counter || ["defenderDraw", ...droidPayments, "opponent", "intercept", "response", "responsePay", "fastResolve", "trade", "harmony", "harmonyPay", "secondAttack", "done"].includes(phase),
    fanDamage: earlyTrade && openingDealt ? 2 : droidDefeated ? 1 : dealt ? incoming - prevented : 0,
    championDamage: previousDamage + (target === "beatrice" ? damage : 0) + (phase === "done" ? 7 : 0),
    defeated: cleared || (target === "retainer" && damage >= 3),
  };
}

export function opponentBoard(phase: Phase, target?: AttackTarget, opening?: Turn["opening"]) {
  const combat = combatBoard(phase, target, opening);
  if (isFinish(phase)) {
    const board = finalState({ phase, target, opening });
    return { hand: board.hand, memory: board.memory, leveled: true, damage: board.damage, retainer: !combat.defeated, droid: false, onStack: board.announcing };
  }
  if (isSecondTurn(phase)) {
    return { ...secondTurn[phase], retainer: !combat.cleared, droid: false, onStack: false, damage: combat.championDamage };
  }
  const payment = retainerPayments.findIndex(step => step === phase);
  const onStack = payment >= 0;
  const beforeDraw = phase === "roll" || phase === "order" || phase === "spirits";

  const retainer = !onStack && !beforeDraw && phase !== "dealt" && phase !== "firstTurn";
  const leveled = retainer && !combat.early && phase !== "boostPay" && !["entered", "ally", "allyPay", "pass"].includes(phase);
  const paid = droidPayments.findIndex(step => step === phase);
  if (phase === "defenderDraw" || paid >= 0) {
    return { droid: false, retainer: !combat.defeated, onStack: paid >= 0, leveled,
      hand: 6 - paid, memory: Math.max(0, paid), damage: combat.championDamage };
  }
  const played = isThirdTurn(phase) && !combat.counter;
  const droid = played && !combat.droidDefeated;
  // Retainer costs three. Leveling banishes one, then two return and one is drawn.
  // The third draw is the Droid. Activating it leaves four in hand and two in memory.
  if (onStack) return { droid, retainer, onStack, leveled, hand: 6 - payment, memory: payment, damage: 0 };
  const hand = !retainer ? (beforeDraw ? 0 : 7) : !leveled ? 3 : played ? 4 : combat.counter ? 7 : 6;
  return { droid, retainer: retainer && !combat.defeated, onStack, leveled, hand, memory: played ? 2 : retainer && !leveled ? 3 : 0, damage: combat.championDamage };
}
