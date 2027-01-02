// The fourth turn starts from the actual damage and surviving allies on turn three.
export const finishSteps = [
  "botWake", "botRecollect", "botDraw", "armaton", "armatonOne", "armatonTwo",
  "link", "linkPaid", "linked", "botSwing", "botHit", "lastWake", "lastRecollect",
  "findLethal", "lastMelody", "payMelody", "melodyReady", "melodySwing", "lastHarmony",
  "payHarmony", "boostReady", "plainReady", "winningSwing", "victory",
] as const;
export type FinishStep = typeof finishSteps[number];

export function isFinish(step: string): step is FinishStep {
  return finishSteps.some(value => value === step);
}

export const plans = [
  { damage: 3, name: "Attack now", cost: 0 },
  { damage: 5, name: "Enjoining Melody", cost: 1 },
  { damage: 7, name: "Breezy Consonance", cost: 2 },
  { damage: 12, name: "Melody → attack → Harmony → attack", cost: 3 },
] as const;
export type Plan = typeof plans[number]["damage"];

export function finishBoard(step: FinishStep, initialDamage: number, retainer: boolean) {
  const reached = (key: FinishStep) => finishSteps.indexOf(step) >= finishSteps.indexOf(key);
  const needed = 19 - initialDamage;
  const plan = plans.find(p => p.damage >= needed)!.damage;
  const melody = plan === 5 || plan === 12;
  const double = plan === 12;
  const firstHit = double && reached("lastHarmony");
  const finalPower = plan === 12 ? 7 : plan;
  const damage = initialDamage + (firstHit ? 5 : 0) + (step === "victory" ? finalPower : 0);
  const botTurn = !reached("lastWake");
  const linked = reached("linked");
  const cost = retainer ? 0 : Number(reached("armatonOne")) + Number(reached("armatonTwo"));
  const paid = cost + Number(reached("linkPaid"));
  const hand = 4 + 2 * Number(reached("botRecollect")) + Number(reached("botDraw"))
    - Number(!retainer && reached("armaton")) - Number(reached("link")) - paid;
  return {
    plan, needed, damage, firstHit, finalPower, botTurn, linked, hand, retainer,
    memory: step === "botWake" ? 2 : paid,
    hasAlly: retainer || reached("link"),
    announcing: reached("armaton") && !linked,
    botRested: reached("botSwing"),
    botHit: reached("botHit"),
    fanRested: botTurn || step === "melodySwing" || (firstHit && !reached("boostReady")) || reached("winningSwing"),
    fanPower: step === "boostReady" || step === "winningSwing" ? finalPower : melody && reached("melodyReady") ? 5 : 3,
    melodyUsed: melody && reached("melodyReady"),
    harmonyUsed: plan >= 7 && reached("boostReady"),
  };
}

export function finishGuide(step: FinishStep, board: ReturnType<typeof finishBoard>) {
  const { retainer } = board;
  const ally = retainer ? "DisCorp Retainer" : "Modular Armaton";
  const remaining = 19 - board.damage;
  const lines: Record<FinishStep, [string, string, string?]> = {
    botWake: ["Beatrice’s fourth turn", "I wake my field and skip materialization. Gusty Fan’s damage cleared at turn end, but it’s still rested.", "Recollect 2 cards"],
    botRecollect: ["Six cards in hand", "Both payments for my Droid are back in my hand. Time to draw.", "Draw for Beatrice"],
    botDraw: ["Seven cards in hand", retainer ? "My Retainer survived. I’ll link Protocol/AGGRESSION to it." : "My Retainer is gone. I’ll play Modular Armaton to give my Program an Automaton to link to.", retainer ? "Play Protocol/AGGRESSION" : "Play Modular Armaton"],
    armaton: ["Modular Armaton", "My ally costs two reserve. Watch my hand and memory.", "Reserve first card"],
    armatonOne: ["One payment left", "One card is face down. I’ll reserve the second.", "Reserve second card"],
    armatonTwo: ["Two paid", "We both pass. My Automaton enters awake, ready for a link.", "Play Protocol/AGGRESSION"],
    link: ["Link a Program", `I’ll target ${ally} with Protocol/AGGRESSION. It costs one reserve.`, "Reserve 1 card"],
    linkPaid: ["Resolve the link", "We both pass. The Program stays on the field attached to my ally.", "Resolve Protocol/AGGRESSION"],
    linked: ["A 5-power attack", "My ally has 2 base power, +1 from the link and +2 for its next attack from On Enter.", "Attack Casella"],
    botSwing: ["Casella is defending", "Gusty Fan can’t intercept. Casella has no power to retaliate. We both pass.", "Deal 5 damage"],
    botHit: ["Casella takes 5", "My attack bonus is spent. I’ll end my turn with my ally rested and no way to intercept.", "Start Casella’s turn"],
    lastWake: ["Casella’s fourth turn", "Gusty Fan wakes up with its buff counter. I’ll skip materialization and take back all five cards.", "Recollect 5 cards"],
    lastRecollect: ["Enjoining Melody returns", "Opening Refrain drew this Melody into memory last turn. Let’s see our last draw.", "Draw for turn"],
    findLethal: [`Find lethal · ${remaining} to go`, "Gusty Fan starts at 3 power. With Enjoining Melody and Breezy Consonance available, which play wins for the least reserve?"],
    lastMelody: ["Play Enjoining Melody", "Start with the Melody. Gusty Fan gets +2 for activating a Melody or Harmony, just once this turn."],
    payMelody: ["Pay for Enjoining Melody", board.plan === 12 ? "Reserve one other card. Keep Breezy Consonance for after the first attack." : "Reserve one card. We only need a single attack."],
    melodyReady: ["Gusty Fan has 5 power", "We’ll skip the optional ally. My Cleric bonus gives Empower 3. I’ll take three aria counters instead.", "Attack for 5"],
    melodySwing: ["First attack", "Beatrice can’t retaliate or redirect. We both pass.", "Deal 5 to Beatrice"],
    lastHarmony: [`${remaining} damage to go`, board.firstHit ? "Play Breezy Consonance. Harmonize wakes Gusty Fan because we already played a Melody." : "Play Breezy Consonance. The Harmony gives Gusty Fan +2 through its own ability and +2 for its next attack."],
    payHarmony: ["Pay for Breezy Consonance", "Reserve two cards and target Gusty Fan."],
    boostReady: ["Ready for 7", "2 base + 1 buff + 2 from Gusty Fan + 2 for this attack. Beatrice has no Intercept.", "Attack for 7"],
    plainReady: ["No extra cards needed", "Gusty Fan already has enough power. Let’s attack Beatrice directly.", "Attack for 3"],
    winningSwing: ["Resolve the last attack", `Both players pass. Beatrice has ${board.damage} damage on 19 life. This hit deals ${board.finalPower}.`, "Resolve lethal damage"],
    victory: ["Victory · Casella wins", `Our last hit dealt ${board.finalPower}. Beatrice now has ${board.damage} damage on 19 life. That defeats her champion and wins us the game!`],
  };
  return lines[step];
}
