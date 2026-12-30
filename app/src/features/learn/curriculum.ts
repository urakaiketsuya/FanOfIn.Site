import { additionalKeywordLessons, cardKeywordLessons, keywordActionLessons, keywordRules, labelKeywordLessons } from "./keywordLessons";

export interface Question {
  prompt: string;
  choices: [string, string, string];
  correct: 0 | 1 | 2;
  explanation: string;
}

export interface Lesson {
  id: string;
  title: string;
  teaching?: string;
  card?: string;
  source: string;
  questions: [Question, ...Question[]];
}

interface Track {
  title: string;
  description: string;
  lessons: Lesson[];
}

const rules = "https://rules.gatcg.com";
const keywords = keywordRules;
const costs = `${rules}/game-mechanics/game-mechanics-playing-cards/playing-cards-costs-and-memory`;
const timing = `${rules}/game-mechanics/game-mechanics-timing-and-permissions`;
const basics = "https://www.gatcg.com/article/getting-started";

export const tracks: Track[] = [
  {
    title: "Keywords",
    description: "Practice reading abilities and actions on real cards.",
    lessons: [
      {
        id: "intercept", title: "Intercept", card: "Aesan Protector", source: `${keywords}#intercept`,
        teaching: "When your champion is attacked, your awake ally with Intercept can redirect the attack to itself if it’s a legal target and obeys you.",
        questions: [
          { prompt: "Your champion is attacked. Aesan Protector is awake, obeys you, and is a legal target. What can you do?", choices: ["Cancel the attack", "Redirect it to Aesan Protector", "Redirect it to any ally"], correct: 1, explanation: "Intercept lets the ally take the attack in place of your champion." },
          { prompt: "Your champion is attacked while Aesan Protector is already rested. Does its Intercept trigger?", choices: ["Yes, and it wakes up", "Yes, if your champion is awake", "No"], correct: 2, explanation: "The ally with Intercept must be awake when your champion is attacked." },
        ],
      },
      {
        id: "vigor", title: "Vigor", card: "Beacon Knight", source: `${keywords}#vigor`,
        teaching: "Vigor wakes a unit at the beginning of your end phase when its trigger resolves.",
        questions: [
          { prompt: "Beacon Knight attacked this turn and is rested. What does Vigor do?", choices: ["Wake it as the end phase begins and Vigor resolves", "Wake it immediately after combat", "Give it another attack during combat"], correct: 0, explanation: "Vigor triggers as your end phase begins. The unit wakes when that ability resolves." },
          { prompt: "Does Beacon Knight’s Vigor trigger at the beginning of your opponent’s end phase?", choices: ["Yes, if it is rested", "No", "Yes, if it attacked this turn"], correct: 1, explanation: "Vigor triggers at the beginning of your end phase." },
        ],
      },
      {
        id: "floating-memory", title: "Floating Memory", card: "Angelic Channeling", source: `${keywords}#floating-memory`,
        teaching: "While paying a memory cost, you can banish a card with Floating Memory from your graveyard to cover one point of that cost.",
        questions: [
          { prompt: "Angelic Channeling is in your graveyard. What can its Floating Memory pay for?", choices: ["One reserve cost", "An entire memory cost of any size", "One point of a memory cost"], correct: 2, explanation: "One card with Floating Memory covers one point of a memory cost." },
          { prompt: "Angelic Channeling is in your hand. Can you banish it from there using Floating Memory?", choices: ["No", "Yes, during materialization", "Yes, if your memory is empty"], correct: 0, explanation: "Floating Memory pays from the graveyard." },
        ],
      },
    ],
  },
  {
    title: "How to play",
    description: "Pay costs, take a turn, and enter combat.",
    lessons: [
      {
        id: "costs", title: "Reserve and memory", card: "Lorraine, Wandering Warrior", source: costs,
        teaching: "Reserve cards from your hand into memory to pay a reserve cost. A memory cost normally banishes random cards from your memory.",
        questions: [
          { prompt: "You activate a card from your hand with reserve cost 2. How do you pay?", choices: ["Banish two cards from memory", "Put two other cards from your hand into memory", "Discard two cards"], correct: 1, explanation: "You choose two other cards from your hand to reserve." },
          { prompt: "You materialize Lorraine, Wandering Warrior. You have three cards in memory and no Floating Memory. How do you pay her memory cost of 1?", choices: ["Choose one card in your hand to reserve", "Choose which card in memory to banish", "Randomly select one card in memory and banish it"], correct: 2, explanation: "Pay the one-point memory cost by banishing one randomly selected card from memory." },
        ],
      },
      {
        id: "turn-order", title: "A turn in order", source: basics,
        teaching: "Wake Up comes first, followed by Materialize, Recollection, Draw, Main, and End. Declaring an attack takes you from Main into Combat.",
        questions: [
          { prompt: "When do the cards still in your memory return to your hand?", choices: ["During Recollection", "During Draw", "During End"], correct: 0, explanation: "Recollection returns the remaining cards in your memory to your hand." },
          { prompt: "Which phase comes first?", choices: ["Draw", "Recollection", "Materialize"], correct: 2, explanation: "You may materialize before recollecting your remaining memory or drawing for the turn." },
        ],
      },
      {
        id: "combat", title: "Attack and retaliate", source: basics,
        teaching: "During your Main Phase with Opportunity and an empty Effects Stack, an eligible awake ally can rest to attack a legal target. An eligible awake defender with power can rest to retaliate.",
        questions: [
          { prompt: "You can declare an attack with your awake ally. What happens to the ally when it attacks?", choices: ["It stays awake", "It rests", "It goes to memory"], correct: 1, explanation: "An ally rests when it declares an attack." },
          { prompt: "Your ally attacks an opposing ally. The defender legally retaliates and both remain in combat. When do they deal combat damage?", choices: ["The attacker deals damage first", "The defender deals damage first", "Both deal damage at the same time"], correct: 2, explanation: "Attack and retaliation damage are dealt simultaneously in the damage step." },
        ],
      },
    ],
  },
  {
    title: "Judge practice",
    description: "Decide what happens in table scenarios.",
    lessons: [
      {
        id: "opportunity", title: "Opportunity and the stack", source: timing,
        questions: [
          { prompt: "In a two-player game, Alex activates a card and passes Opportunity. Blake activates a legal fast response, then Blake and Alex pass in succession. Which activation resolves first?", choices: ["Alex’s activation", "Blake’s activation", "Both resolve together"], correct: 1, explanation: "Blake’s response is the top layer of the Effects Stack. After it resolves, players get another chance to act before Alex’s activation can resolve." },
          { prompt: "Alex has Opportunity during their Main Phase and an activation is on the stack. With no effect granting special permission, can Alex activate a slow action?", choices: ["Yes, because it’s Alex’s turn", "Yes, if the pending card belongs to Alex", "No"], correct: 2, explanation: "Normal slow timing requires the turn player’s Main Phase, Opportunity, and an empty Effects Stack." },
        ],
      },
      {
        id: "payment-calls", title: "Cost payment calls", source: costs,
        questions: [
          { prompt: "Alex paid a reserve cost and placed the activation on the stack. Before it resolves, Alex wants to swap a reserved card for a card in hand. Can they?", choices: ["No", "Yes, while Alex still has Opportunity", "Yes, if they reserve the same number"], correct: 0, explanation: "Alex can change the selection before confirming it and putting the activation on the stack. Once it’s on the stack, the reserved cards stay in memory even if the activation fails to resolve." },
          { prompt: "Blake is paying a memory cost of 2 with three cards in memory and one eligible Floating Memory card in the graveyard. Can Blake see the random selection before deciding whether to use Floating Memory?", choices: ["Yes, if no cards have been banished", "No, declare Floating Memory before determining how many cards to select randomly", "Yes, if both players agree"], correct: 1, explanation: "Blake declares whether to use Floating Memory before the random selection. Using it here means banishing the chosen graveyard card and one randomly selected memory card together." },
        ],
      },
      {
        id: "attack-targets", title: "Taunt and attack targets", card: "Aethercloak Sentinel", source: `${keywords}#taunt`,
        questions: [
          { prompt: "Alex declares a normal single-target attack. Apart from Taunt, both the opponent’s awake Aethercloak Sentinel and their champion are valid targets. Which target must Alex declare?", choices: ["The champion", "Either target", "Aethercloak Sentinel"], correct: 2, explanation: "Taunt requires Alex to choose the awake Sentinel if able. Its Spellshroud does not bar this attack declaration." },
          { prompt: "The opponent’s only ally with Taunt is rested. Alex can legally attack the opponent’s champion. Does Taunt prevent that declaration?", choices: ["No", "Yes, even while rested", "Yes, unless the champion is also rested"], correct: 0, explanation: "Taunt imposes its targeting requirement only while the unit with Taunt is awake." },
        ],
      },
    ],
  },
];

const expandedKeywordLessons = [
  ...additionalKeywordLessons,
  ...labelKeywordLessons,
  ...keywordActionLessons,
  ...cardKeywordLessons,
];

export const keywordLessons = [...tracks[0].lessons, ...expandedKeywordLessons]
  .sort((first, second) => first.title.localeCompare(second.title));

export const lessons = [...tracks.flatMap(track => track.lessons), ...expandedKeywordLessons];
