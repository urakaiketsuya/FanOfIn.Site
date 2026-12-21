import { practiceAlly, readFirstGame, reserveCards, yourSpirit } from "./firstGame";

export const secondTurnPath = "/learn?walkthrough=second-turn";
export const levelOneChampion = "Jin, Fate Defiant";

interface StepContent {
  phase: string;
  title: string;
  instruction: string;
  action: string;
  cards: string[];
  wrong?: { action: string; hint: string };
}

const secondTurnSteps = {
  prepare: {
    phase: "Opponent’s turn",
    title: "Prepare a second card in memory",
    instruction: "Your opponent passes Opportunity to you in their Main Phase. Play the fast action Aenean Ward targeting your Droid. After you pay and both players pass, the Ward resolves. Its protection expires during end-of-turn cleanup.",
    action: "Play Aenean Ward",
    cards: ["Aenean Ward", practiceAlly],
  },
  wake: {
    phase: "Wake Up",
    title: "Wake your ally",
    instruction: "At the start of this phase, all your rested objects wake together as a turn-based action. Turn Delivery Droid upright.",
    action: "Wake Delivery Droid",
    wrong: { action: "Draw a card", hint: "Wake Up comes first. You’ll draw after Materialize and Recollection." },
    cards: [practiceAlly],
  },
  announce: {
    phase: "Materialize",
    title: "Choose a level 1 champion",
    instruction: "Reveal Jin from your material deck. His printed level is exactly one higher than your Spirit’s printed level. His memory cost is 1.",
    action: "Announce Jin’s materialization",
    wrong: { action: "Recollect my memory", hint: "Materialize comes before Recollection. The cards in memory are still available to pay Jin’s cost." },
    cards: [yourSpirit, levelOneChampion],
  },
  pay: {
    phase: "Materialize",
    title: "Pay 1 memory",
    instruction: "You have two cards in memory. Select one at random and banish it to pay Jin’s cost.",
    action: "Randomly banish 1 from memory",
    wrong: { action: "Choose a card from hand", hint: "The random selection for Jin’s memory cost comes from your memory zone. Reserving a card from hand pays a reserve cost." },
    cards: [levelOneChampion],
  },
  resolve: {
    phase: "Materialize",
    title: "Resolve the materialization",
    instruction: "Jin is on the Effects Stack. After you and your opponent both pass in succession, put Jin on top of Spirit of Fire. The Spirit stays underneath as part of Jin’s lineage.",
    action: "Pass and put Jin on top of Spirit of Fire",
    cards: [levelOneChampion, yourSpirit],
  },
  recollect: {
    phase: "Recollection",
    title: "Return your remaining memory to hand",
    instruction: "Once the stack is empty and both players pass, return the card still in memory to your hand as a turn-based action.",
    action: "Recollect the remaining card",
    wrong: { action: "Take back the banished card too", hint: "Recollection only returns cards from memory. The card you paid stays banished." },
    cards: [levelOneChampion],
  },
  draw: {
    phase: "Draw",
    title: "Draw for your turn",
    instruction: "Recollection is finished. Draw one card from your main deck to reach Main.",
    action: "Draw 1 card",
    cards: [levelOneChampion],
  },
} satisfies Record<string, StepContent>;

type Step = keyof typeof secondTurnSteps;
const stepOrder = Object.keys(secondTurnSteps) as Step[];

export interface SecondTurnProgress {
  step: number;
  firstReserve: typeof reserveCards[number];
  banished: typeof reserveCards[number] | null;
}

const storageKey = "learn/second-turn/v1";
export const secondTurnLength = stepOrder.length;

export function secondTurnStep(progress: SecondTurnProgress): StepContent | undefined {
  const key = stepOrder[progress.step];
  return key ? secondTurnSteps[key] : undefined;
}

function passed(progress: SecondTurnProgress, step: Step) {
  return progress.step > stepOrder.indexOf(step);
}

export function secondTurnBoard(progress: SecondTurnProgress) {
  const { firstReserve, banished } = progress;
  const prepared = passed(progress, "prepare");
  const recollected = passed(progress, "recollect");
  const returned = recollected && banished ? reserveCards.find(card => card !== banished) : undefined;
  return {
    hand: 6 - 2 * Number(prepared) + Number(recollected) + Number(passed(progress, "draw")),
    memory: recollected ? 0 : 1 + Number(prepared) - Number(banished !== null),
    champion: passed(progress, "resolve") ? "Level 1" : "Level 0",
    ally: passed(progress, "wake") ? "Awake" : "Rested",
    extraReserve: reserveCards.find(card => card !== firstReserve),
    returned,
  };
}

export function advanceSecondTurn(progress: SecondTurnProgress): SecondTurnProgress {
  const step = stepOrder[progress.step];
  if (!step) return progress;
  return {
    ...progress,
    step: progress.step + 1,
    banished: step === "pay" ? reserveCards[Math.floor(Math.random() * reserveCards.length)] : progress.banished,
  };
}

export function newSecondTurn(firstReserve = readFirstGame().reserved ?? reserveCards[0]): SecondTurnProgress {
  return { step: 0, firstReserve, banished: null };
}

export function readSecondTurn(firstReserve?: SecondTurnProgress["firstReserve"]): SecondTurnProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as SecondTurnProgress | null;
    if (saved && Number.isInteger(saved.step) && saved.step >= 0 && saved.step <= secondTurnLength &&
      reserveCards.some(card => card === saved.firstReserve) &&
      (passed(saved, "pay") ? reserveCards.some(card => card === saved.banished) : saved.banished === null)) return saved;
  } catch {
    // Resume requires readable browser storage.
  }
  return newSecondTurn(firstReserve);
}

export function saveSecondTurn(progress: SecondTurnProgress) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
