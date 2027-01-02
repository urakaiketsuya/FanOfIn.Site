import { cards, type CardId, type Turn } from "./practiceTurn";
import type { Plan } from "./finish";

const goals: Partial<Record<Turn["phase"], string>> = {
  ally: "Play a Resonator ally",
  play: "Play a Melody that lets Casella sing",
  response: "Play a fast Melody",
  harmony: "Wake Gusty Fan",
  lastMelody: "Play a 1-cost Melody",
  lastHarmony: "Boost Gusty Fan’s next attack",
  songs: "Choose a Song that prevents damage",
  pass: "Main phase · Turn 2",
  boosted: "Main phase · Turn 2",
  attack: "Choose an attack target",
  declared: "Attack declared",
  thirdDraw: "Main phase",
  findLethal: "Win for the least reserve",
};

export function challengeGoal(phase: Turn["phase"], title: string, cost: number) {
  if (cost) return "Reserve cards";
  return goals[phase] ?? title;
}

export function challengeHint(phase: Turn["phase"], speaker: string, message: string, suggested: CardId[], plan?: Plan) {
  if (suggested.length) {
    const choices = suggested.map(id => cards[id].name).join(", ");
    return phase === "allyPay"
      ? `Keep Breezy Consonance in hand. I’d reserve ${choices}.`
      : `For Breezy Consonance, I’d reserve ${choices}.`;
  }
  if (phase === "findLethal") {
    if (plan === 3) return "Gusty Fan already has 3 power with its buff counter. Attack now without spending a card.";
    if (plan === 5) return "Enjoining Melody costs just one reserve and brings Gusty Fan to 5 power. That’s enough.";
    if (plan === 7) return "Breezy Consonance activates Gusty Fan’s bonus and boosts its next attack. That’s 7 damage for two reserve.";
    return "Play Enjoining Melody and attack for 5. Then use Breezy Consonance to wake Gusty Fan and attack for 7 more.";
  }
  if (phase === "harmony" || phase === "lastHarmony") return "Play Breezy Consonance. It boosts our next attack and can wake Gusty Fan if we played a Melody this turn.";
  if (phase === "responsePay") return "Keep Breezy Consonance for after combat. Reserve two other cards to pay for Opening Refrain.";
  if (phase === "order") return "Beatrice rolled higher. Reveal our Spirits together before we draw.";
  if (phase === "retaliation" || phase === "openingDefense") return "Only the defender can retaliate here. Compare its power with Gusty Fan’s life before resolving damage.";
  if (phase === "intercept") return "Beatrice can redirect our attack with Hiemal Disruption Droid. Let Intercept resolve before responding.";
  if (phase === "trade") return "Resolve both hits together. Our buff counter gives Gusty Fan enough life to survive.";
  if (speaker === "Beatrice") {
    switch (phase) {
      case "firstTurn": return "Beatrice goes first. She skips her draw and can’t attack until next turn.";
      case "announce": case "reserveOne": case "reserveTwo": case "reserveThree":
        return "Count the face-down cards in Beatrice’s memory. DisCorp Retainer needs three before it enters.";
      case "entered": return "DisCorp Retainer is awake. We’re going second, so we draw a card and can attack this turn.";
      case "openingDamage": return "Damage to Spirit of Water will stay on Beatrice when she levels up.";
      case "wake": case "reveal": case "paid":
        return "Beatrice can level up by banishing one random card from memory. Watch which cards stay behind.";
      case "leveled": case "recollected": case "botWake": case "botRecollect":
        return "Beatrice takes back the cards still in memory before she draws for turn.";
      case "drawn": return "It’s our turn. We wake our cards before deciding whether to level up.";
      case "end": return "We hit Beatrice directly. Our damage prevention expires when we end the turn.";
      case "counterattack": return "We left DisCorp Retainer alive. I can’t retaliate, so I’ll take 2 damage.";
      case "defenderDraw": case "droidReveal": case "droidOne": case "droidPaid": case "opponent":
        return "Hiemal Disruption Droid costs two reserve. If it stays awake, it can intercept our next attack.";
      case "secondAttack": return "The Droid is gone. Our second attack can reach Beatrice for all 7 damage.";
      case "botDraw": case "armaton": case "armatonOne": case "armatonTwo":
        return "Watch for an Automaton on Beatrice’s field. She needs one to link Protocol/AGGRESSION.";
      case "link": case "linkPaid": case "linked": case "botSwing":
        return "Protocol/AGGRESSION adds 1 power and another 2 for the next attack. I’ll take 5 damage.";
      case "botHit": return "Her attacker is rested. Now we can wake Gusty Fan and look for lethal.";
    }
  }
  return message;
}
