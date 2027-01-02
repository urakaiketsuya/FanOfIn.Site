import type { Turn } from "./practiceTurn";

type Line = [title: string, speaker: "Casella" | "Beatrice", message: string];

const guide: Record<Turn["phase"], Line> = {
  roll: ["Roll for first turn", "Casella", "High roll goes first. I’ve set up this practice roll so we can go second."],
  order: ["Beatrice goes first", "Beatrice", "I rolled a five to your three. I’ll start. Let’s reveal our Spirits together."],
  spirits: ["Both Spirits enter", "Casella", "Our Spirits are here! Their On Enter abilities give us seven cards each."],
  dealt: ["Both players have seven cards", "Casella", "See Gusty Fan in our hand? Keep that ally in mind while Beatrice plays."],
  firstTurn: ["Beatrice’s first turn", "Beatrice", "I’m first, so I skip my draw. I’ll start my main phase with seven cards."],
  announce: ["DisCorp Retainer · 0 of 3 paid", "Beatrice", "I’m playing DisCorp Retainer. The yellow 3 means I owe three other cards from my hand."],
  reserveOne: ["DisCorp Retainer · 1 of 3 paid", "Beatrice", "One card face down in memory. That leaves me five in hand."],
  reserveTwo: ["DisCorp Retainer · 2 of 3 paid", "Beatrice", "That’s two in memory. One more will cover the cost."],
  reserveThree: ["DisCorp Retainer · 3 of 3 paid", "Beatrice", "Paid in full. We both pass without responding, so my ally can enter."],
  entered: ["DisCorp Retainer enters", "Beatrice", "My three payment cards stay in memory. I’ll end my turn. Draw one to start yours."],
  ally: ["Play Gusty Fan", "Casella", "Our Spirit gives us Wind access. Let’s play Gusty Fan."],
  allyPay: ["Pay 3 reserve", "Casella", "Pick three cards to reserve. Next turn we’ll lose one of them at random when I level up."],
  pass: ["Gusty Fan enters", "Casella", "Let’s leave Gusty Fan awake and pass. Our three cards stay in memory."],
  wake: ["Beatrice’s second turn", "Beatrice", "Everything on my field is awake. Remember those three cards I reserved? I can spend one now."],
  reveal: ["Materialize Beatrice", "Beatrice", "Here’s my level 1 card. The blue 1 means I banish one random card from memory."],
  paid: ["Memory cost paid", "Beatrice", "You can see which card I banished. The other two stay in memory for now."],
  leveled: ["Beatrice reaches level 1", "Beatrice", "I’ve leveled up over Spirit of Water. I’ll skip compiling Programs and recollect both cards."],
  recollected: ["Two cards returned", "Beatrice", "That brings me from three cards to five. I still get to draw for turn."],
  drawn: ["Six cards in hand", "Beatrice", "Six in hand. I’ll pass without attacking. Your turn!"],
  level: ["Your second turn", "Casella", "We’re awake. Those three cards we reserved for Gusty Fan can pay for my level-up."],
  casellaReveal: ["Materialize Casella", "Casella", "See the blue 1 on my card? Banish one random card from memory to pay it."],
  casellaPaid: ["Memory cost paid", "Casella", "Two left in memory. We both pass, so put me on top of Spirit of Wind."],
  casellaEntered: ["Casella reaches level 1", "Casella", "My On Enter gives me Empower 2. Let’s use my inherited ability to take two aria counters instead."],
  casellaAria: ["Two aria counters", "Casella", "I’ll keep the counters. Bring both cards in memory back to our hand."],
  casellaRecollected: ["Six cards in hand", "Casella", "Six in hand! Now draw one fresh card from our main deck."],
  play: ["You drew Opening Refrain", "Casella", "There’s our opening note. Play Opening Refrain in our main phase."],
  reserve: ["Pay 2 reserve", "Casella", "Pick two other cards from our hand to put face down in memory."],
  resolve: ["Resolve Opening Refrain", "Casella", "Our Melody gave Gusty Fan +2 power. First, draw straight into memory."],
  sing: ["Casella sings", "Casella", "That’s my cue! We can copy a Song and activate it. I’ve got two aria to spend."],
  songs: ["Choose Chromatic", "Casella", "Only we can see these Songs. Let’s choose Chromatic for Gusty Fan."],
  chromatic: ["Pay for Chromatic", "Casella", "Those two pips are my aria counters. Spend both on a copy of Chromatic targeting Gusty Fan."],
  premiere: ["Chromatic’s Premiere", "Casella", "I’m singing Chromatic for the first time. Turn it face up and give our Wind ally a buff counter."],
  protect: ["Resolve Chromatic", "Casella", "Gusty Fan is at 5 power. Resolve my Song to prevent the next 3 damage to that ally this turn."],
  attack: ["Choose Gusty Fan’s target", "Casella", "We’ve got 5 power. Attack Beatrice directly, or take on her Retainer to see my Song protect Gusty Fan."],
  declared: ["Attack declared", "Casella", "Gusty Fan rests to attack. We both pass before retaliation. No damage yet!"],
  retaliation: ["Beatrice can’t retaliate", "Beatrice", "I have no power stat, so I can’t retaliate. My Retainer can’t do it for me."],
  end: ["Beatrice takes 5 damage", "Beatrice", "I take all 5 damage. Gusty Fan takes none, so Chromatic’s 3 prevention points expire unused at turn end."],
  opponent: ["Beatrice plays Simple Bot", "Beatrice", "I skip materialization and draw to seven. I reserve two for Simple Bot. My six influence lets me draw one into memory."],
  recollect: ["Recollection", "Casella", "Beatrice passed. Gusty Fan woke up and we skipped materialization. Let’s recollect all three cards."],
  done: ["Memory returned", "Casella", "We’ve got our two payment cards back, plus the Gusty Fan we drew into memory. Next comes our draw phase."],
};

export function practiceLine(phase: Turn["phase"], target?: Turn["target"]): Line {
  if (target === "retainer") {
    if (phase === "retaliation") return ["DisCorp Retainer retaliates", "Beatrice",
      "I’ll rest my Retainer to retaliate. Both allies deal damage at once, even though mine won’t survive."];
    if (phase === "end") return ["Chromatic prevents 2 damage", "Casella",
      "My Song stopped both points! The Retainer goes to the graveyard. We still have 1 point of prevention this turn."];
  }
  return guide[phase];
}
