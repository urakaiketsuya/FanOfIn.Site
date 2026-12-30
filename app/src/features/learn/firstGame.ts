export const firstGamePath = "/learn?walkthrough=first-game";
export const yourSpirit = "Spirit of Fire";
export const opposingSpirit = "Spirit of Water";
export const practiceAlly = "Delivery Droid";
export const reserveCards = ["Fireball", "Creative Shock"] as const;
type ReserveCard = typeof reserveCards[number];

interface Step {
  id: string;
  phase: string;
  title: string;
  instruction: string;
  action?: string;
  alternatives?: { label: string; hint: string }[];
  cards?: readonly string[];
}

export const firstGameSteps: readonly Step[] = [
  {
    id: "decks", phase: "Setup", title: "Set out your decks",
    instruction: "Put your main and material decks in their zones. Shuffle the main deck and offer it to your opponent to cut or shuffle.",
    action: "Shuffle and present my main deck",
    alternatives: [{ label: "Shuffle my material deck", hint: "Shuffle and present your main deck. You’ll choose cards from your material deck during the game." }],
  },
  {
    id: "order", phase: "Setup", title: "Determine who goes first",
    instruction: "Agree on a random method to decide who starts. In this practice game, your opponent gets the first turn.",
    action: "Set the turn order",
  },
  {
    id: "spirits", phase: "Setup", title: "Reveal your starting champion",
    instruction: "Handle any pre-game actions in turn order. Then both players reveal their level 0 champions from their material decks and put them on the field.",
    action: "Reveal both Spirits", cards: [yourSpirit, opposingSpirit],
  },
  {
    id: "opening", phase: "Setup", title: "Draw your opening hand",
    instruction: "Resolve the starting Spirits’ On Enter abilities in turn order. Each player draws seven cards. The first chance to play a card comes after both opening hands are drawn.",
    action: "Resolve the On Enter abilities", cards: [yourSpirit, opposingSpirit],
  },
  {
    id: "opponent", phase: "Opponent’s first turn", title: "Watch the first player’s turn",
    instruction: "Your opponent starts in Main. The first player in a two-player Standard game skips their first draw and can’t attack this turn. Here they pass through Main and End.",
    action: "Start my turn",
  },
  {
    id: "draw", phase: "Your first turn", title: "Choose your opening phase",
    instruction: "You’re going second. On your first turn, skip Wake Up, Materialize, and Recollection.",
    action: "Draw one card",
    alternatives: [{ label: "Materialize a card", hint: "You skip Materialize on your first turn. As the second player, you start with Draw." }],
  },
  {
    id: "play", phase: "Main", title: "Choose an ally to play",
    instruction: "Delivery Droid costs one reserve. Declare that you’re activating it before choosing a card to pay.",
    action: "Activate Delivery Droid", cards: [practiceAlly],
  },
  {
    id: "reserve", phase: "Main", title: "Pay the reserve cost",
    instruction: "Choose one other card from your hand to put face down into memory. Either card shown can pay.",
    cards: reserveCards,
    alternatives: [{ label: "Reserve Delivery Droid", hint: "Delivery Droid is the card you’re activating. Use a different card from your hand to pay." }],
  },
  {
    id: "resolve", phase: "Main", title: "Resolve the ally",
    instruction: "Delivery Droid’s activation is on the Effects Stack. You have Opportunity first. Once you and your opponent both pass in succession, the Droid enters the field awake.",
    action: "Pass and resolve Delivery Droid", cards: [practiceAlly],
  },
  {
    id: "attack", phase: "Main", title: "Choose an attack target",
    instruction: "Your Delivery Droid is awake and has 1 power. Because you went second, it can attack on your first turn. Choose an enemy unit.",
    action: "Attack Spirit of Water",
    alternatives: [{ label: "Attack my Spirit of Fire", hint: "You can only attack a legal target you don’t control. Pick your opponent’s Spirit." }],
    cards: [practiceAlly, opposingSpirit],
  },
  {
    id: "retaliation", phase: "Combat · Retaliation", title: "Check for retaliation",
    instruction: "Your Droid rested to attack. The opposing Spirit has no power stat and can’t retaliate. Neither player has a response.",
    action: "Pass to the Damage Step", cards: [practiceAlly, opposingSpirit],
  },
  {
    id: "damage", phase: "Combat · Damage", title: "Deal combat damage",
    instruction: "Both players pass before damage. Delivery Droid deals 1 damage, so the opposing champion gains one damage counter.",
    action: "Mark 1 damage", cards: [practiceAlly, opposingSpirit],
  },
  {
    id: "end", phase: "Main", title: "Finish your turn",
    instruction: "After the End of Combat step, you’re back in Main. Both players pass through Main and End to hand over the turn.",
    action: "End my turn", cards: [practiceAlly, opposingSpirit],
  },
];

const reserveStep = firstGameSteps.findIndex(step => step.id === "reserve");
const storageKey = "learn/first-game/v1";

export interface FirstGameProgress {
  step: number;
  reserved: ReserveCard | null;
}

export function newFirstGame(): FirstGameProgress {
  return { step: 0, reserved: null };
}

export function readFirstGame(): FirstGameProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as FirstGameProgress | null;
    if (saved && Number.isInteger(saved.step) && saved.step >= 0 && saved.step <= firstGameSteps.length &&
      (saved.step > reserveStep ? reserveCards.some(card => card === saved.reserved) : saved.reserved === null)) return saved;
  } catch {
    // Resume requires readable browser storage.
  }
  return newFirstGame();
}

export function saveFirstGame(progress: FirstGameProgress) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
