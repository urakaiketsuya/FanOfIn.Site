// Section IDs from the official glossary. Keep longest phrases ahead of shorter matches.
const keywords = `active-memory aenean-progression aethercalling agility-n ambush brew bulwark cascade
casella-sings champion-bonus class-bonus class-locked cleave critical command commanded-will-n
divine-relic efficiency element-bonus elysian-aura empower-n ephemerate exalted-resonance
fast-activation first-boon floating-memory foster hindered interdiction imbue immortality
inherited-effect intercept kindle-n level-locked-n level-restriction lineage-keyword lineage-release
link link-shield memory-n multistrike-n omnishroud on-attack on-banish on-charge-n on-death
on-enter on-foster on-hit on-kill on-leave on-premiere prepare preserve pride ranged renewable
reservable retort-n spellshroud spirit-dissonance starcalling steadfast stealth taunt true-sight
unblockable vigor`;

const definitions = new Map<string, string>();
function add(section: string, id: string, ...terms: string[]) {
  for (const term of terms) definitions.set(term, `https://rules.gatcg.com/glossary/${section}#${id}`);
}
const abilities = "keywords-and-abilities";
for (const id of keywords.split(/\s+/)) {
  add(abilities, id, id.replace(/-(n|keyword)$/, "").replaceAll("-", " "));
}
add(abilities, "casella-sings", "sing", "singing");
add(abilities, "on-premiere", "premiere");
add(abilities, "preserve", "preserved");

const terms = "game-terms";
for (const id of ["awake", "banish", "copy", "element", "fast", "influence", "level-up", "reserve", "reveal"]) {
  add(terms, id, id.replaceAll("-", " "));
}
add(terms, "activate-activating", "activate", "activating");
add(terms, "buff-counters", "buff counter", "buff counters");
add(terms, "rest-rested", "rest", "rests", "rested");
add(terms, "retaliate-retaliation", "retaliate", "retaliates", "retaliation");
add(terms, "opportunity-term", "opportunity");
add(terms, "banish", "banished");
add(terms, "reserve", "reserved");

const pattern = new RegExp(String.raw`\b(${[...definitions.keys()].sort((a, b) => b.length - a.length).join("|")})\b`, "gi");

export default function RuleText({ children }: { children: string }) {
  return children.split(pattern).map((part, i, parts) => {
    // Plain memory is a zone. Memory N+ is a conditional keyword.
    if (i % 2 === 0 || (part.toLowerCase() === "memory" && !/^\s+\d+\+/.test(parts[i + 1]))) return part;
    return <a key={i} href={definitions.get(part.toLowerCase())} target="_blank" rel="noopener noreferrer"
      aria-label={`${part} definition (opens in a new tab)`}
      className="relative inline-block rounded font-semibold after:absolute after:left-1/2 after:top-1/2 after:h-12 after:w-full after:min-w-12 after:-translate-x-1/2 after:-translate-y-1/2 text-ctp-blue underline decoration-dotted underline-offset-4 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-offset-2">
      {part}
    </a>;
  });
}
