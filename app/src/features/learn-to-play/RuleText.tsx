import { useState } from "react";
import { DefinitionCards } from "./TutorialCards";
import { mentionedCards, type TutorialCard } from "./cardMentions";
import DialogSheet from "../../components/ui/DialogSheet";
import { additionalKeywordLessons } from "../learn/keywordLessons";

type Definition = { title: string; meaning: string };
const definitions = new Map<string, Definition>();
function add(title: string, meaning: string, ...aliases: string[]) {
  const definition = { title, meaning };
  for (const term of [...title.replace(/ N\+?$/, "").split(" / "), ...aliases]) {
    definitions.set(term.toLowerCase(), definition);
  }
}

for (const { title, teaching } of additionalKeywordLessons) {
  if (teaching) add(title, teaching);
}

// Additional entries from the Grand Archive Keywords and Abilities and Game Terms glossaries.
add("Active Memory", "Before banishing random cards from memory, you may sacrifice this object to pay 1 memory.");
add("Casella Sings", "Choose a Song from your Song deck. You may activate a copy by paying its cost. If you do, turn the original Song face up.", "sing", "singing");
add("Exalted Resonance", "If another player has enabled the Exalted element, you can ignore this card’s Exalted requirement.");
add("Floating Memory", "Before banishing random cards from memory, you may banish this card from your graveyard to pay 1 memory.");
add("Intercept", "When your champion is attacked, you may redirect the attack to this awake ally if it obeys you and is a legal target.");
add("On Premiere", "This ability triggers the first time you activate a Song with this name during the game.", "premiere");
add("Spirit Dissonance", "At the start of the game’s first main phase, each player puts one card from hand or memory on the bottom of their deck. This happens only once.");
add("Vigor", "This unit wakes up at the start of your end phase when Vigor resolves.");
add("Activate", "Announce the card or ability, make any required choices and pay its costs. It goes on the stack so players can respond before it resolves.", "activating");
add("Awake", "An upright unit is awake. You can rest it to attack or retaliate if the rules allow it.");
add("Banish", "Move the card to its owner’s banishment zone. It stays there unless an effect moves it.", "banished");
add("Buff counter", "Each buff counter gives a unit +1 power and +1 life.", "buff counters");
add("Copy", "Make a duplicate of a card or effect. When Casella copies a Song, the original stays in her Song deck.");
add("Element", "The symbol at the top right tells you the card’s element. You normally need access to that element to play it.");
add("Fast", "You can activate a fast card on either player’s turn whenever you have the opportunity to act.");
add("Harmonize", "This bonus applies if you’ve already activated a Melody this turn. Breezy Consonance can then wake the unit it targets when you have the class bonus.");
add("Influence", "Count the cards in your hand and memory together. Four in hand and two in memory give you six influence.");
add("Level up", "Put the next champion card on top of your current champion. The cards underneath form its lineage.");
add("Opportunity", "Your chance to take a legal action or pass. Players can respond to a card before it resolves.");
add("Reserve", "To pay a reserve cost, move that many other cards from your hand face down into memory.", "reserved");
add("Rest", "Turn an awake card sideways. It stays rested until it wakes up.", "rests", "rested");
add("Retaliation", "An awake defending unit with power can rest to deal damage back to its attacker. Both deal damage at the same time.", "retaliate", "retaliates");
add("Reveal", "Show the card to all players. Revealing a card alone doesn’t change its zone.");

const phrases = [...definitions.keys()].sort((a, b) => b.length - a.length).join("|");
const pattern = new RegExp(String.raw`\b(${phrases})\b`, "gi");

export default function RuleText({ children, cards = [] }: { children: string; cards?: TutorialCard[] }) {
  const [selected, select] = useState<Definition>();
  return <>
    {children.split(pattern).map((part, i, parts) => {
      // Plain memory is a zone. Memory N+ is a conditional keyword.
      if (i % 2 === 0 || (part.toLowerCase() === "memory" && !/^\s+\d+\+/.test(parts[i + 1]))) return part;
      const definition = definitions.get(part.toLowerCase());
      if (!definition) return part;
      return <button key={i} type="button" aria-haspopup="dialog" aria-label={`${part} definition`}
        onClick={() => select(definition)}
        className="inline-block min-h-12 min-w-12 cursor-pointer rounded font-semibold sm:pointer-fine:min-h-0 sm:pointer-fine:min-w-0 text-ctp-blue underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-offset-2">
        {part}
      </button>;
    })}
    {selected && <DialogSheet compact title={selected.title} onDismiss={() => select(undefined)}>
      <p className="p-1 leading-relaxed">{selected.meaning}</p>
      <DefinitionCards cards={mentionedCards(selected.meaning, cards)} />
    </DialogSheet>}
  </>;
}
