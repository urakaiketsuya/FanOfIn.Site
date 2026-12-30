import { functionalPatterns } from "./cardFunctions";
import { normalizedCardRules as normalizedRules, cardQuantityPattern as quantity, championCounterPattern as counter, cardResourcesFromRules as resources } from "@gatcg/shared";
import type { Card } from "@gatcg/shared";

interface Pattern {
  input: string;
  outcome: string;
  mode: string;
}

const summon = new RegExp(`\\bsummon (?:an additional|${quantity}) ([a-z -]{2,40}?) tokens?\\b`);
const placement = new RegExp(`\\bput (?:another|an additional|${quantity}) ([a-z-]+) counters? on (.+)`);
const outcomes = [
  [/\bdeals? [^.]{0,35}damage to (?!your champion|you\b)/, "Damage"],
  [/\bdraw \w+ cards? into your memory/, "Draw into memory"],
  [/\bdraw \w+ cards?,? (?:(?:then|and) )?discard/, "Draw and discard"],
  [/\bdraw \w+ cards?\b/, "Draw"],
  [/\brecover (?:\d+|x)\b/, "Recover"],
  [/\bglimpse \d+/, "Glimpse"],
  [/\bnegate target/, "Negate"],
  [/\brest (?:up to \w+ )?target (?:ally|unit)/, "Rest a unit"],
  [/\bwake up your champion/, "Wake your champion"],
  [/\bwake up target (?:ally|unit)/, "Wake a unit"],
  [/\bprevent (?:the next |all |\d+ |that ).{0,45}damage/, "Prevent damage"],
  [/\bput the top (?:\w+ )?cards? of your deck into your graveyard/, "Mill your deck"],
  [/\blook at the top (?:\w+ )?cards? of your deck/, "Inspect your deck"],
  [/\bload self into target unloaded gun/, "Load into a Gun"],
  [/\bempower \d+/, "Empower"],
  [/\bgain agility \d+/, "Gain agility"],
  [/\bgather\b/, "Gather"],
  [/\bbecomes? marked\b/, "Mark"],
  [/\b(?:gets?|gains?) \+[\dx]+ ?power/, "Increase power"],
  [/\b(?:gets?|gains?) -[\dx]+ ?power/, "Reduce power"],
  [/\b(?:has|gains) unblockable/, "Unblockable"],
  [/\bgains critical/, "Critical"],
] as const;

// Preserve the resource and destination. Two cards summoning different tokens
// or putting counters on different objects are not interchangeable.
function payoff(clause: string): string | undefined {
  const token = clause.match(summon);
  if (token) return "Summon " + token[1];
  const added = clause.match(placement);
  if (added) {
    const target = added[2].match(/^(your champion|self|each ally|target unit|target ally)\b/);
    if (target) return `Add ${added[1]} to ${target[1]}`;
  }
  const destroy = clause.match(/\bdestroy (?:up to one |another )?(?:target |that |the hit )(ally|unit|item|weapon|phantasia|champion)\b/);
  if (destroy) return "Destroy " + destroy[1];
  return outcomes.find(([re]) => re.test(clause))?.[1];
}

// These clauses already have a specific gate. Keep these outcomes out of the
// unconditional matcher so "Class Bonus" alone cannot group unrelated cards.
function gatedPayoff(clause: string) {
  const cost = clause.match(/this card costs \(?\d+\)? less to (activate|materialize)/);
  if (cost) return cost[1] === "activate" ? "Reduce activation cost" : "Reduce materialization cost";
  const sacrifice = clause.match(/sacrifice an object named ([a-z -]{1,40})$/);
  if (sacrifice) return "Sacrifice " + sacrifice[1];
  if (/\bnegate each card activation/.test(clause)) return "Negate";
  if (/\bend the combat phase/.test(clause)) return "End combat";
  if (/\bopponent discards?/.test(clause)) return "Opponent discards";
  if (/\beach player draws/.test(clause)) return "Each player draws";
  if (/\b(?:that player|controller) draws/.test(clause)) return "Player draws";
  if (/\b\w+ sings\b/.test(clause)) return "Sing";
  if (/\bbanish a program card .+ compiled/.test(clause)) return "Compile Program";
  if (/\breturn an automaton ally card from your graveyard to your memory/.test(clause)) return "Retrieve Automaton";
  if (/\bdestroy (?:two |all )?(?:target )?non-champion objects?/.test(clause)) return "Destroy non-Champion";
  if (/^pay \(\d+\) or sacrifice self$/.test(clause)) return "Pay or sacrifice self";
  if (/^sacrifice self$/.test(clause)) return "Sacrifice self";
  if (/destroy all non-automaton allies/.test(clause)) return "Destroy non-Automaton allies";
  if (/wake up and transform/.test(clause)) return "Wake and transform";
  if (/level up your champion/.test(clause)) return "Level up";
  if (/\bwake up /.test(clause)) return "Wake";
  if (/\b(?:has|gains?) (?:\w+ )?ranged/.test(clause)) return "Ranged";
  const keyword = clause.match(/\b(?:has|gains?) (stealth|spellshroud|vigor|cleave|intercept|true sight|immortality)/);
  if (keyword) return "Gain " + keyword[1];
  if (/\b(?:get|gets) \+\d+ ?life/.test(clause)) return "Increase life";
  if (/\b(?:get|gets) \+\d+ level/.test(clause)) return "Increase level";
  if (/\bbecomes? distant/.test(clause)) return "Become distant";
  if (/\bsuppress (?:up to one )?target ally/.test(clause)) return "Suppress ally";
  if (/\bnegate (?:up to one )?target/.test(clause)) return "Negate";
  if (/\bempower x/.test(clause)) return "Empower";
  if (/\bput \w+ durability counters? on/.test(clause)) return "Repair weapon";
  if (/\bput an omen counter on/.test(clause)) return "Create omen";
  if (/\b(?:put|move) [^.]*sheen counters? (?:on|onto|to) your fractured memories/.test(clause)) return "Store sheen";
  if (/\bput [^.]*static counters? on/.test(clause)) return "Add static";
  if (/\bput [^.]*buff counters? on/.test(clause)) return payoff(clause) ?? "Add buff";
  if (/\bdeal [^.]*damage split among/.test(clause)) return "Split damage";
  if (/\bdeal [^.]*damage to your champion/.test(clause)) return;
  return payoff(clause);
}

// The key includes the gate, including its resource, zone and polarity.
// Different quantities of the same payment can still be compared.
const nestedGate = /\b(?:if|as long as) (you control (?:an? |another )?[a-z -]{1,35}(?:ally|item|object|weapon)|your champion is distant|you've activated a [a-z -]{1,32} card this turn|you have (?:one|two|three|four|five|six|seven|eight|ten) or more [a-z -]+ cards in your graveyard|an opponent controls three or more units|you have one or more attack omens), ([^.:\n]+)/;
const gates: RegExp[] = [
  new RegExp(nestedGate.source, "g"),
  /\b(whenever you activate (?:a|an) [a-z -]{1,32} card|whenever your champion attacks|when you reveal this card from your memory), ([^.:\n]+)/g,
  /\b(banish (?:a|two|three|four|five) [a-z-]+ element cards? from your graveyard|discard a [a-z-]+ element card|banish a card at random from your memory|return one of your omens to your hand|remove \w+ (?:sheen counters? from your fractured memories|\w+ counters? from your champion))\.\s*if you do, ([^.:\n]+)/g,
  /\b(banish a [a-z-]+ element card from your graveyard|remove \w+ (?:buff|durability|charge|refinement) counters? from self)\s*:\s*([^.:\n]+)/g,
  /\[(level \d+\+|sheen \d+\+|memory \d+\+|damage \d+\+)\]\s*([^.:\n[]+)/g,
  /\b(cardistry)\s*—\s*\(\d+\):\s*([^.:\n]+)/g,
];

function conditionalPatterns(rules: string, patterns: Pattern[], card: Card) {
  for (const re of gates) {
    for (const [, gate, clause] of rules.matchAll(re)) {
      if (/^(?:if |as long as |choose )/.test(clause)) continue;
      const outcome = gatedPayoff(clause);
      if (!outcome) continue;
      const input = gate.replace(/^banish (?:a|two|three|four|five) ([a-z-]+) element cards? /, "banish $1 element cards ")
        .replace(/^remove \w+ (\w+) counters? from /, "remove $1 counters from ");
      // A threshold on a self buff should not match a tribal anthem or
      // a bonus applied to a linked weapon.
      if (/^(level|damage|memory|sheen) /.test(input) && outcome === "Increase power") {
        const subject = clause.split(/ gets? \+/)[0];
        const self = subject === "self" || subject === card.name?.toLowerCase().replaceAll("’", "'");
        const recipient = self ? card.types?.find(t => t !== "UNIQUE")?.toLowerCase() ?? "self" : subject;
        patterns.push({ input, mode: "", outcome: "Increase power of " + recipient });
      } else {
        patterns.push({ input, mode: "", outcome });
      }
    }
  }
  for (const [, clause] of rules.matchAll(/\bstarcalling\s*—\s*\(\d+\)\s+([^.:\n]+)/g)) {
    const outcome = gatedPayoff(clause);
    if (outcome) patterns.push({ input: "Starcalling", mode: "", outcome });
  }
  // A replay keyword describes a cost. Require a printed action payoff
  // as well so that unrelated Ephemerate bodies never match by keyword.
  if (/\bephemerate\s*—/.test(rules)) {
    const action = rules.trim().match(/^(?:\[[^\]]+\]\s*)?(deal |recover |summon |target (?:unit|ally) |put )([^.\n]+)/);
    const outcome = action && gatedPayoff(action[1] + action[2]);
    if (outcome) patterns.push({ input: "Ephemerate", mode: "", outcome });
  }
  for (const [, action, resource] of rules.matchAll(/this card costs \d+ less to (activate|materialize) for (?:each|every (?:two|three)) ([a-z -]{2,55})[.\n]/g)) {
    patterns.push({ input: resource.trim().replace(/^of up to two /, ""), mode: "", outcome: "Reduce cost to " + action });
  }
  for (const [, amount, clause] of rules.matchAll(/deluge (\d+) — (?:on enter: )?(?:if|as long as) (?:you have|there are) [^,\n]*water element cards in your graveyard, ([^.:\n]+)/g)) {
    const outcome = gatedPayoff(clause);
    if (outcome) patterns.push({ input: "Deluge " + amount, mode: "", outcome });
  }
}

// Resolve each bullet independently. Choices require two distinct shared
// outcomes. A table instead retains the row label (stage, range or direction).
function branchPatterns(rules: string, patterns: Pattern[]) {
  const lines = rules.split("\n");
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trimStart().startsWith("•")) continue;
    const header = lines[i - 1].trim();
    const table = header.match(/(cascade|depending on [^—–\n]+)[—–]$/)?.[1];
    const choices = /\bchoose (?:one|two|up to two)\b/.test(header);
    const options = new Set<string>();
    while (i < lines.length && lines[i].trimStart().startsWith("•")) {
      const bullet = lines[i++].trim().slice(1).trim();
      const row = bullet.match(/^([^—–]{1,32})[—–]\s*(.+)/);
      const body = (row?.[2] ?? bullet).split(".")[0].trim();
      // Preserve what a variable controls, not just the new value of X.
      const outcome = /^x is \d+ instead$/.test(body) && header.includes("generate up to x ")
        ? "Generate " + header.split("generate up to x ")[1].split(" cards")[0]
        : gatedPayoff(body);
      if (!outcome) continue;
      if (table && row) {
        patterns.push({ input: table + " · " + row[1].trim(), mode: "", outcome });
      } else if (choices && !row) {
        const level = body.match(/^\[level \d+\+\]/)?.[0];
        options.add(level ? level + " " + outcome : outcome);
      }
    }
    const sorted = [...options].sort();
    for (const [index, first] of sorted.entries()) {
      for (const second of sorted.slice(index + 1)) {
        patterns.push({ input: "Choice", mode: "", outcome: first + " / " + second });
      }
    }
  }
}

const trigger = /\b(on champion hit|on attack|on kill|on ally hit|on hit|on enter|on death|on leave|on foster|on premiere|banish self|sacrifice self|discard this card from your hand|sacrifice (?:a|one) powercell|discard a card|banish a card from your graveyard|rest)\s*:\s*([^.:\n]+)/g;
const payment = /\b(sacrifice a powercell|discard a card|banish a card(?: with floating memory)? from your graveyard|banish self|sacrifice self|pay \(\d+\))\. if you do, ([^.:\n]+)/g;
const timing = /\b(at the beginning of your (?:recollection|end|materialize) phase|whenever your champion levels up|whenever you recover|whenever an ally dies|whenever an ally you control becomes fostered|whenever you (?:brew|activate (?:a|an) [a-z -]{1,32} card)|whenever an ally you control dies|whenever you sacrifice a powercell), ([^.:\n]+)/g;
const additional = /as an additional cost to activate this card, (sacrifice (?:a|an) [a-z -]{1,32}|discard a card|banish a card with floating memory from your graveyard)\.\s*([^.:\n]+)/g;

export function mechanics(card: Card) {
  const text = normalizedRules(card);
  const { produced, consumed } = resources(card, text);
  const patterns: Pattern[] = [];
  if (text.includes("•")) branchPatterns(text, patterns);
  // A mode must never become a standalone trigger or a threshold outside
  // its menu. Keep it in resource discovery because it can be selected.
  const rules = text.replace(/^[ \t]*•.*$/gm, "");
  conditionalPatterns(rules, patterns, card);

  function record(input: string, mode: string, clause: string) {
    if (/\bis imbued,/.test(clause)) return; // handled as an Imbue payoff
    if (/\bwas brewed,/.test(clause)) input += " when brewed";
    const outcome = payoff(clause);
    if (!outcome) return;
    if (input === "on enter" && outcome === "Draw" && card.subtypes?.includes("SPIRIT")) input = "Spirit on enter";
    if (input === "on enter" && /^(?:Draw|Increase power)/.test(outcome)) {
      const condition = clause.match(/^if (you control (?:an? )?[a-z -]{1,40}|you are devoted|you have no cards in your hand),/);
      if (condition) input += " if " + condition[1];
    }
    patterns.push({ input, mode, outcome });
  }
  for (const match of rules.matchAll(/\bwas prepared, ([^.:\n]+)/g)) {
    if (consumed.has("preparation")) record("preparation counter", "Prepare", match[1]);
  }
  for (const match of rules.matchAll(/\b(?:as long as|if) [^.,:\n]{1,48} is imbued, ([^.:\n]+)/g)) {
    record("imbued", "", match[1]);
  }
  for (const match of rules.matchAll(counter("remove"))) {
    const tail = rules.slice(match.index + match[0].length);
    const ability = tail.match(/^\s*:\s*([^.:\n]+)/);
    const free = tail.match(/^ to activate this card from your memory without paying its reserve cost\.\s*([^.:\n]+)/);
    if (ability || free) record(match[1] + " counter", free ? "Free activation" : "Remove", (ability ?? free)![1]);
  }
  for (const re of [trigger, payment, timing, additional]) {
    for (const [, input, clause] of rules.matchAll(re)) {
      if (/\bwas prepared\b/.test(clause)) continue;
      // A nested gate carries more information than its outer trigger.
      // Don't also emit "On Enter → Draw" for a Harmonize payoff.
      if (/^(?:if|as long as) /.test(clause) && nestedGate.test(clause)) continue;
      record(input, "", clause);
    }
  }
  for (const match of rules.matchAll(/\bcosts? \(?\d+\)? less to activate if you control (?:a|an) ([a-z -]{2,40})\./g)) {
    patterns.push({ input: "control " + match[1], mode: "", outcome: "Reduce cost" });
  }
  // Standalone interaction spells need a specific target or zone as well
  // as an action. Never use the generic damage or draw outcome on its own.
  const first = rules.trim().replace(/^(?:\[[^\]]+\]\s*)+/, "");
  const bounce = first.match(/^return target ((?:attacking |rested )?ally(?: you control)?) to its owner's (hand|memory)/);
  if (bounce) patterns.push({ input: bounce[1], mode: "", outcome: "Return to " + bounce[2] });
  const retrieve = first.match(/^return target (?:[a-z]+ element )?(\w+) card from your graveyard to your (hand|memory)/);
  if (retrieve) patterns.push({ input: retrieve[1] + " in graveyard", mode: "", outcome: "Return to " + retrieve[2] });
  const negate = first.match(/^negate target ((?:spell |non-attack )?card activation|trigger)( unless its controller pays)?(?=[., ])/);
  if (negate) patterns.push({ input: negate[1], mode: "", outcome: negate[2] ? "Negate unless paid" : "Negate" });
  const prevent = first.match(/^prevent the next [\dx+lv]+ (non-combat |combat )?damage that would be dealt to (?:up to one )?(target (?:unit|ally|champion)|your champion|each unit you control)\b/);
  if (prevent) patterns.push({ input: prevent[2], mode: "", outcome: "Prevent " + (prevent[1] ?? "") + "damage" });
  const removal = first.match(/^destroy target (item or weapon|rested ally|attacking ally|non-champion object)(?=\.| with )/);
  if (removal) patterns.push({ input: removal[1], mode: "", outcome: "Destroy" });
  // A common entry draw should not swamp a more distinctive second
  // ability, e.g. Focusing Round loading into a Gun.
  if (!patterns.length) patterns.push(...functionalPatterns(rules, card.name));
  const distinctive = patterns.filter(p => !(p.input === "on enter" && p.outcome.startsWith("Draw")));
  return { produced, consumed, patterns: distinctive.length ? distinctive : patterns };
}

export function sharedPatterns(source: Pattern[], candidate: Pattern[]) {
  return source.flatMap((a) => {
    const matches = candidate.filter(b => b.input === a.input && b.outcome === a.outcome);
    return matches.map(b => ({
      id: a.input + b.mode + a.outcome,
      label: b.mode === "Prepare" ? `Prepare → ${a.outcome}`
        : b.mode === "Free activation" ? `Spend a ${a.input} → Free activation → ${a.outcome}`
        : [b.mode, a.input, "→", a.outcome].filter(Boolean).join(" "),
      priority: a.mode === b.mode ? 0 : [a.mode, b.mode].includes("Free activation") ? 2 : 1,
    }));
  }).sort((a, b) => a.priority - b.priority).slice(0, 1);
}
