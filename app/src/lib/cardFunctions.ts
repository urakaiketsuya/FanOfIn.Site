// Fallback only. Each key combines an action with its target, resource or
// restriction. A keyword or common outcome alone is never a relationship.
export function functionalPatterns(rules: string, cardName: string) {
  const matches: { input: string; outcome: string; mode: string }[] = [];
  function add(input: string, outcome: string) {
    matches.push({ input, outcome, mode: "" });
  }

  const name = cardName?.toLowerCase().replaceAll("’", "'");
  if (name) rules = rules.replaceAll(name + " gets ", "self gets ").replaceAll(name + " has ", "self has ");
  const lines = rules.split("\n").map(line => line.trim()).filter(Boolean);
  const link = lines.find(line => /^(?:fast activation, )?(?:automaton )?ally link\b/.test(line));
  const kindle = lines.some(line => /^(?:\[class bonus\] )?kindle \d+\b/.test(line));
  for (const line of lines) {
    const shield = line.match(/^the next time damage would be dealt to your champion this turn, prevent (that damage|all but 1 of that damage|\d+ of that damage)(?:\.| and )/);
    if (shield) {
      const amount = shield[1] === "that damage" ? "Prevent all damage"
        : shield[1].startsWith("all but") ? "Leave 1 damage" : "Prevent a fixed amount";
      add("Next hit on your champion", amount);
    }

    if (link) {
      const recipient = link.startsWith("automaton") ? "Automaton Ally Link" : "Ally Link";
      const buff = line.match(/^linked ally gets ([^.]+)/)?.[1];
      if (buff && !/can't|loses|until end of turn/.test(buff)) {
        const stats = ["power", "life"].filter(stat => new RegExp("\\+\\d+ ?" + stat + "\\b").test(buff));
        if (stats.length) add(recipient, "Grant " + stats.join(" and "));
      }
    }

    const burn = line.match(/^deal [\d+x]+ damage to target (champion|unit)\b/);
    if (kindle && burn) add("Kindle", "Damage target " + burn[1]);
    if (/^your champion becomes distant\./.test(line)) add("Your champion", "Become distant");
    if (/\bthat unit doesn't wake up during its controller's next wake up phase/.test(line) && /\btarget unit\b/.test(line)) {
      add("Target unit", "Skip next wake-up");
    }
    if (/\bthose allies don't wake up during their controller's next wake up phase/.test(line)) {
      add("Multiple allies", "Skip next wake-up");
    }

    const boon = line.match(/^as you gain this boon, ([^.]+)\./)?.[1];
    if (boon) {
      if (/^draw (?:a|two|three) cards?$/.test(boon)) add("Gain a boon", "Draw cards");
      if (/^empower \d+$/.test(boon)) add("Gain a boon", "Empower");
      const token = boon.match(/^summon (?:a|an|two|three) ([a-z -]+) tokens?( rested)?$/);
      if (token) add("Gain a boon", "Summon " + token[1] + (token[2] ?? ""));
    }

    const plain = line.replace(/^(?:\[[\w' ]+ bonus\]\s*)+/, "");
    zoneChanges(line, plain, add);
    conditionalBenefits(plain, add);
    variableEffects(plain, add);
  }
  return matches;
}

type Add = (input: string, outcome: string) => void;

function zoneChanges(line: string, plain: string, add: Add) {
  // Keep the exchange ratio and order. Optional discards, memory draws
  // and discards paid as a cost are different decisions.
  const filter = line.match(/^draw (a|two|three) cards?, then discard (a|two) cards?\./);
  if (filter) add("Draw " + filter[1] + " card" + (filter[1] === "a" ? "" : "s"),
    filter[2] === "a" ? "Discard a card" : "Discard two cards");
  const bottom = line.match(/^(sacrifice self: )?(?:you may )?put a card from your hand on the bottom of your deck\. if you do, draw a card\./);
  if (bottom) add(bottom[1] ? "Sacrifice self and put a hand card under your deck" : "Put a hand card under your deck", "Draw a card");

  const exile = line.match(/^(?:on (?:enter|premiere): )?banish up to \w+ target cards? from a single graveyard\./);
  if (exile) add("Single graveyard", "Banish targeted cards");
  const retrieve = line.match(/^(?:then )?return (?:up to one )?(?:target|a|an) ([a-z -]+) card from your graveyard to your (hand|memory)\./);
  if (retrieve) add(retrieve[1] + " in graveyard", "Return to " + retrieve[2]);

  if (/^you may banish a card with floating memory from your graveyard rather than pay this card's reserve cost\./.test(plain)) {
    add("Banish Floating Memory from graveyard", "Replace reserve cost");
  }
  const float = plain.match(/^you may banish (?:up to \w+|any amount of) cards with floating memory from your graveyard\. draw a card( into your memory)? for each card banished this way\./);
  if (float) add("Banish Floating Memory from graveyard", "Draw" + (float[1] ?? "") + " per card");
  const payment = plain.match(/^(?:rest, )?banish a card with floating memory from your graveyard: (draw a card|put the top \w+ cards of your deck into your graveyard|put a buff counter on self)\b/);
  if (payment) add("Banish Floating Memory from graveyard", payment[1]);
  if (/^put \w+ wither counters? on target non-champion object\./.test(plain)) {
    add("Target non-Champion object", "Add wither counters");
  }

}

function conditionalBenefits(plain: string, add: Add) {
  // Use the same names as the printed "if you control" patterns in
  // cardMechanics, including its distinction between activation and materialization.
  function discount(requirement: string, action: string) {
    if (action === "activate" && /^an? [a-z -]{2,40}$/.test(requirement)) {
      add("control " + requirement.replace(/^an? /, ""), "Reduce cost");
    } else {
      add("Control " + requirement, action === "activate" ? "Reduce activation cost" : "Reduce materialization cost");
    }
  }
  // Both word orders occur in printed continuous abilities. Preserve the
  // entire requirement, including subtype and minimum count.
  const condition = plain.match(/^as long as you control ([^,]+), ([^.]+)/);
  const trailing = plain.match(/^([^.]+) as long as you control ([^.]+)/);
  const requirement = condition?.[1] ?? trailing?.[2];
  const benefit = condition?.[2] ?? trailing?.[1];
  if (requirement && benefit) {
    const input = "Control " + requirement;
    if (/^your champion gets \+\d+ level$/.test(benefit)) add(input, "Raise champion level while controlled");
    if (/^this card costs \d+ less to activate$/.test(benefit)) discount(requirement, "activate");
    if (/^this card costs \d+ less to materialize$/.test(benefit)) discount(requirement, "materialize");
    if (/^self gets \+\d+ ?power/.test(benefit)) add(input, "Increase own power");
    const keyword = benefit.match(/^self has (taunt|intercept|stealth|vigor)$/);
    if (keyword) add(input, "Gain " + keyword[1]);
  }
  const targetDiscount = plain.match(/^this card costs \d+ less to activate if (?:it targets|its activation targets) (?:a|an) ([a-z -]+)\./);
  if (targetDiscount) add("Target " + targetDiscount[1], "Reduce activation cost");
  const trailingDiscount = plain.match(/^this card costs \d+ less to (activate|materialize) if you control ([^.]+)\./);
  if (trailingDiscount) discount(trailingDiscount[2], trailingDiscount[1]);

}

function variableEffects(plain: string, add: Add) {
  // Follow a variable payment only into its adjacent "this way" payoff.
  const variable = plain.match(/\b(banish|discard) (?:up to \w+|any amount of) ([a-z -]+?) cards? from (your graveyard|your memory|your hand)\. (?:for each card (banished|discarded) this way, (draw a card(?: into your memory)?|recover \d+|gather|self gets \+\d+ ?power)|(draw a card(?: into your memory)?) for each card (banished|discarded) this way)\./);
  if (variable) {
    const [, action, resource, zone, before, effect, draw, after] = variable;
    if ((before ?? after) === action + "ed") {
      add(action + " " + resource + " cards from " + zone, (effect ?? draw) + " per card");
    }
  }
  const scaling = plain.match(/^deal [\d+x]+ damage to target (unit|champion|ally), where x is the amount of ([^.]+)\./);
  if (scaling) add("Count " + scaling[2], "Scale damage to target " + scaling[1]);
  const power = plain.match(/^self gets (?:\+x ?power,? where x is the amount of|\+\d+ ?power for each) ([^.]+)\./);
  if (power) add("Count " + power[1], "Scale own power");
}
