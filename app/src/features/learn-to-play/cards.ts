// Percentages for the Re:Collection printings, measured from the top left.
export type Part = [label: string, explanation: string, x: number, y: number, width: number, height: number];

interface Example {
  name: string;
  slug: string;
  parts: Part[];
}

const nameLine: Part = ["Name", "That’s my full name at level 1. Look for a different title at each level.", 17, 3, 66, 7];
const norm: Part = ["Element", "Norm is the neutral element. You can use Norm cards even when your champion is Wind.", 83, 3, 13, 10];
const reserve: Part = ["Reserve", "Put this many other cards from your hand face down into memory to play this card.", 4, 3, 13, 10];

export const examples: Record<"champion" | "action" | "ally", Example> = {
  champion: {
    name: "Casella, Volant Songstress", slug: "casella-volant-songstress",
    parts: [
      ["Level", "I’m level 1. Start with Spirit of Wind at level 0. Materialize me on top of it.", 4, 3, 13, 8],
      nameLine,
      ["Memory", "My blue 1 costs one random card from memory. Banish it to level up.", 5, 11, 11, 7],
      norm,
      ["Type", "I’m your champion. My class is Cleric, and my subtypes include Angel and Human.", 5, 65, 62, 6],
      ["Rules", "When I enter, I can take two aria counters instead of Empower 2. I keep that ability as I level up.", 5, 71, 90, 19],
      ["Life", "I have 19 life. If I take that much damage, we lose. Defeat their champion first!", 80, 90, 16, 6],
    ],
  },
  action: {
    name: "Opening Refrain", slug: "opening-refrain",
    parts: [
      reserve, norm,
      ["Type", "This one-time action is a Cleric Skill and a Melody. Watch what a Melody does for Gusty Fan.", 5, 65, 56, 6],
      ["Rules", "Draw straight into memory. Then I can sing! Copy a Song from our Song deck and activate the copy.", 5, 71, 90, 15],
      ["Flavor", "The italic quote adds a little story. It has no effect on play.", 5, 86, 90, 5],
      ["Speed", "Fast means you can respond on either player’s turn when you have the opportunity to act.", 76, 91, 20, 5],
    ],
  },
  ally: {
    name: "Gusty Fan", slug: "gusty-fan",
    parts: [
      reserve,
      ["Element", "The green symbol means Wind. Spirit of Wind gives you access to Wind, even under me.", 83, 3, 13, 10],
      ["Type", "An ally stays on your field and can attack. Gusty Fan is a Warrior, a Resonator and a Human.", 5, 65, 64, 6],
      ["Rules", "My Opening Refrain is a Melody. Activating a Melody or Harmony gives Gusty Fan +2 power this turn.", 5, 72, 90, 9],
      ["Power", "The sword shows 2 power. An unmodified attack deals 2 damage.", 63, 90, 16, 6],
      ["Life", "The heart shows 3 life. Three damage defeats this ally. Surviving allies clear their damage at the end of the turn.", 80, 90, 16, 6],
      ["Printing", "ReC-SKY identifies the set. 027 is the collector number. Use these to find this printing.", 4, 95, 37, 5],
    ],
  },
};
