import { finishGuide, isFinish, type FinishStep } from "./finish";
import { finalState } from "./practiceTurn";
import type { Turn } from "./practiceTurn";

type Line = [title: string, speaker: "Casella" | "Beatrice", message: string, action?: string];

const guide: Record<Exclude<Turn["phase"], FinishStep>, Line> = {
  roll: ["Roll for first turn", "Casella", "Practice decks have preset draws. High roll goes first. I’ve set up this practice roll so we can go second."],
  order: ["Beatrice goes first", "Beatrice", "I rolled a five to your three. I’ll start. Let’s reveal our Spirits together."],
  spirits: ["Both Spirits enter", "Casella", "Our Spirits are here! Their On Enter abilities give us seven cards each."],
  dealt: ["Both players have seven cards", "Casella", "Gusty Fan and Breezy Consonance are in our opening hand. Together they can swing for 6."],
  firstTurn: ["Beatrice’s first turn", "Beatrice", "I’m first, so I skip my draw and can’t attack yet. I’ll start my main phase with seven cards."],
  announce: ["DisCorp Retainer · 0 of 3 paid", "Beatrice", "I’m playing DisCorp Retainer. The yellow 3 means I owe three other cards from my hand."],
  reserveOne: ["DisCorp Retainer · 1 of 3 paid", "Beatrice", "One card face down in memory. That leaves me five in hand."],
  reserveTwo: ["DisCorp Retainer · 2 of 3 paid", "Beatrice", "That’s two in memory. One more will cover the cost."],
  reserveThree: ["DisCorp Retainer · 3 of 3 paid", "Beatrice", "Paid in full. We both pass without responding, so my ally can enter."],
  entered: ["DisCorp Retainer enters", "Beatrice", "My three payment cards stay in memory. I’ll end my turn. Draw one to start yours."],
  ally: ["Play Gusty Fan", "Casella", "Our Spirit gives us Wind access. Let’s play Gusty Fan."],
  allyPay: ["Pay 3 reserve", "Casella", "Try the three suggested cards. Keep Breezy Consonance for a boost and two other cards to pay for it."],
  pass: ["Gusty Fan enters", "Casella", "We went second, so we can attack on turn 2. Play Breezy Consonance first for 6 power, attack for 2 now, or pass."],
  boostPay: ["Pay for Breezy Consonance", "Casella", "Pick two more cards to reserve. The three already in memory paid for Gusty Fan."],
  boosted: ["Gusty Fan can hit for 6", "Casella", "2 base, +2 for activating a Harmony, and +2 from Breezy Consonance for this attack. Pick a target."],
  openingDeclared: ["Gusty Fan attacks", "Casella", "We rest Gusty Fan to declare the attack. Now the defender can respond."],
  openingDefense: ["No retaliation", "Beatrice", "My Spirit has no power. My Retainer can’t step in for it."],
  openingDamage: ["Damage on Spirit of Water", "Beatrice", "That damage stays on my champion when I level up."],
  wake: ["Beatrice’s second turn", "Beatrice", "Everything on my field is awake. Remember those three cards I reserved? I can spend one now."],
  reveal: ["Materialize Beatrice", "Beatrice", "Here’s my level 1 card. The blue 1 means I banish one random card from memory."],
  paid: ["Memory cost paid", "Beatrice", "You can see which card I banished. The other two stay in memory for now."],
  leveled: ["Beatrice reaches level 1", "Beatrice", "I’ve leveled up over Spirit of Water. I’ll skip compiling Programs and recollect both cards."],
  recollected: ["Two cards returned", "Beatrice", "That brings me from three cards to five. I still get to draw for turn."],
  drawn: ["Six cards in hand", "Beatrice", "Six in hand. I’ll pass without attacking. Your turn!"],
  level: ["Your second turn", "Casella", "We’re awake. One random card in memory will pay for my level-up."],
  casellaReveal: ["Materialize Casella", "Casella", "See the blue 1 on my card? Banish one random card from memory to pay it."],
  casellaPaid: ["Memory cost paid", "Casella", "We both pass, so put me on top of Spirit of Wind."],
  casellaEntered: ["Casella reaches level 1", "Casella", "My On Enter gives me Empower 2. Let’s use my inherited ability to take two aria counters instead."],
  casellaAria: ["Two aria counters", "Casella", "I’ll keep the counters. Bring the remaining cards in memory back to our hand."],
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
  counterattack: ["Retainer attacks Casella", "Beatrice", "You hit me for 5, but my Retainer survived. I draw for turn and rest it to attack Casella. Chromatic expired last turn."],
  counterHit: ["Casella takes 2", "Casella", "I have no power to retaliate. The 2 damage stays on me. Beatrice still has her main phase."],
  defenderDraw: ["Beatrice’s third turn", "Beatrice", "You took out my Retainer. I have no attacker, so I’ll use my draw to set up a defense."],
  droidReveal: ["Hiemal Disruption Droid", "Beatrice", "I drew this defender for turn. I’ll play it for two reserve."],
  droidOne: ["Droid · 1 of 2 paid", "Beatrice", "One card in memory. I’ll reserve one more."],
  droidPaid: ["Droid · 2 of 2 paid", "Beatrice", "We both pass. Now the Droid can enter the field."],
  opponent: ["A defender is ready", "Beatrice", "I’ll leave my Droid awake. It can intercept an attack aimed at me."],
  recollect: ["Your third turn", "Casella", "Gusty Fan wakes up. Let’s skip materialization and recollect our three cards."],
  returned: ["A second Opening Refrain", "Casella", "Our first Melody drew another copy into memory. It’s fast, so we can play it during combat."],
  thirdDraw: ["Attack before playing a card", "Casella", "We drew Breezy Consonance. Save it for later. Gusty Fan starts at 3 power thanks to the buff counter."],
  intercept: ["Gusty Fan attacks Beatrice", "Beatrice", "My awake Droid has Intercept. I’ll redirect the attack to it. Redirecting doesn’t rest it."],
  response: ["Respond before damage", "Casella", "The Droid is defending. Use this opportunity to play Opening Refrain. It’s a fast Melody."],
  responsePay: ["Pay for Opening Refrain", "Casella", "Choose two cards. We’re keeping Breezy Consonance for our second attack."],
  fastResolve: ["A Melody during combat", "Casella", "Our Melody brings Gusty Fan to 5 power. Draw into memory. I’ll skip singing because I have no aria left."],
  trade: ["The Droid retaliates", "Beatrice", "I rest my Droid to retaliate. It will deal 1 damage back. Chromatic won’t protect Gusty Fan this turn."],
  harmony: ["Gusty Fan survives", "Casella", "The Droid took all 5 and went to the graveyard. Gusty Fan has 1 damage on 4 life. Back in main phase, play Breezy Consonance."],
  harmonyPay: ["Pay for Breezy Consonance", "Casella", "Reserve two more cards. We played a Melody this turn, so Harmonize can wake our rested Gusty Fan."],
  awake: ["Gusty Fan wakes up", "Casella", "2 base + 1 buff + 2 from Gusty Fan’s ability + 2 for the next attack. That’s 7 power!"],
  secondAttack: ["A second attack", "Beatrice", "My Droid is gone. I can’t intercept or retaliate, so all 7 damage will reach me."],
  done: ["Two attacks in one turn", "Casella", "You cleared the defender and hit Beatrice for 7. We avoided the Retainer’s attack by defeating it last turn."],
};

export function practiceLine(phase: Turn["phase"], target?: Turn["target"], opening?: Turn["opening"], hasHarmony = true): Line {
  if (isFinish(phase)) {
    const board = finalState({ phase, target, opening });
    const [title, hint, action] = finishGuide(phase, board);
    return [title, board.botTurn ? "Beatrice" : "Casella", hint, action];
  }
  if (!hasHarmony && phase === "allyPay") return ["Pay 3 reserve", "Casella", "Breezy Consonance is in memory. Undo to keep it, or finish paying and attack for 2."];
  if (!hasHarmony && phase === "pass") return ["Gusty Fan enters", "Casella", "We went second, so we can attack now for 2 power or pass."];
  if (opening?.boosted && phase === "casellaRecollected") return ["Five cards in hand", "Casella", "Four cards came back from memory. Draw one for turn."];
  if (opening?.target === "retainer") {
    if (phase === "openingDefense") return ["Retainer retaliates", "Beatrice", "I’ll rest my awake Retainer. It deals 2 back to Gusty Fan at the same time."];
    if (phase === "openingDamage") return ["Gusty Fan takes 2", "Casella", opening.boosted
      ? "Our 6 damage defeats the Retainer. Gusty Fan survives and clears its damage at turn end."
      : "Each ally takes 2 damage. Both survive and clear their damage at turn end."];
    if (opening.boosted && phase === "attack") return ["Attack Beatrice", "Casella", "We cleared the Retainer on our first turn. The way is open for 5 damage."];
    if (opening.boosted && phase === "done") return ["Two attacks in one turn", "Casella", "We defeated both defenders and dealt 12 damage to Beatrice. Our early attack kept me safe."];
  }
  if (opening?.target === "beatrice" && phase === "done") {
    const total = (opening.boosted ? 6 : 2) + (target === "beatrice" ? 5 : 0) + 7;
    return ["Two attacks in one turn", "Casella", `Our opening hit counted too. Beatrice has ${total} damage on 19 life. We need ${19 - total} more to defeat her.`];
  }
  if (phase === "done" && target === "beatrice") return ["Two attacks in one turn", "Casella",
    "We dealt 5 last turn and 7 this turn. That’s 12 damage on Beatrice, but leaving the Retainer alive cost us 2 life."];
  if (target === "retainer") {
    if (phase === "retaliation") return ["DisCorp Retainer retaliates", "Beatrice",
      "I’ll rest my Retainer to retaliate. Both allies deal damage at once, even though mine won’t survive."];
    if (phase === "end") return ["Chromatic prevents 2 damage", "Casella",
      "My Song stopped both points! The Retainer goes to the graveyard. We still have 1 point of prevention this turn."];
  }
  return guide[phase];
}
