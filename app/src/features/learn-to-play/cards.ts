// Percentages for the Re:Collection printings, measured from the top left.
export type Part = [label: string, explanation: string, x: number, y: number, width: number, height: number];

interface Example {
  name: string;
  slug: string;
  parts: Part[];
}

const nameLine: Part = ["Name", "The title identifies this card. Casella has several levels, each with its own full name.", 17, 3, 66, 7];
const norm: Part = ["Element", "Norm is the neutral element. You can use Norm cards even when your champion is Wind.", 83, 3, 13, 10];
const reserve: Part = ["Reserve", "Put this many other cards from your hand face down into memory to play this card.", 4, 3, 13, 10];

export const examples: Record<"champion" | "action" | "ally", Example> = {
  champion: {
    name: "Casella, Volant Songstress", slug: "casella-volant-songstress",
    parts: [
      ["Level", "Level 1. Start with Spirit of Wind at level 0. During materialization, place Casella from your material deck on top of your Spirit.", 4, 3, 13, 8],
      nameLine,
      ["Memory", "The blue 1 is a memory cost. Banish one random card from memory to level up into Casella.", 5, 11, 11, 7],
      norm,
      ["Type", "Champion is her role. Cleric is her class. Angel and Human are subtypes that other cards can refer to.", 5, 65, 62, 6],
      ["Rules", "On Enter happens when Casella arrives. She can take two aria counters instead of Empower 2. Her inherited ability stays with her as she levels up.", 5, 71, 90, 19],
      ["Life", "19 life. If damage on Casella reaches her life, she dies and you lose. Defeat the opposing champion to win.", 80, 90, 16, 6],
    ],
  },
  action: {
    name: "Opening Refrain", slug: "opening-refrain",
    parts: [
      reserve, norm,
      ["Type", "An action has a one-time effect. This one is a Cleric Skill and a Melody. Remember Melody when you look at Gusty Fan.", 5, 65, 56, 6],
      ["Rules", "Draw the top card of your main deck straight into memory. With Casella, you may also copy a Song from your Song deck and activate the copy.", 5, 71, 90, 15],
      ["Flavor", "The italic quote adds a little story. It has no effect on play.", 5, 86, 90, 5],
      ["Speed", "Fast means you can respond on either player’s turn when you have the opportunity to act.", 76, 91, 20, 5],
    ],
  },
  ally: {
    name: "Gusty Fan", slug: "gusty-fan",
    parts: [
      reserve,
      ["Element", "The green symbol means Wind. Spirit of Wind gives you access to Wind, even under Casella.", 83, 3, 13, 10],
      ["Type", "An ally stays on your field and can attack. Gusty Fan is a Warrior, a Resonator and a Human.", 5, 65, 64, 6],
      ["Rules", "Activating a Melody or Harmony gives Gusty Fan +2 power for the turn. Opening Refrain is a Melody.", 5, 72, 90, 9],
      ["Power", "The sword shows 2 power. An unmodified attack deals 2 damage.", 63, 90, 16, 6],
      ["Life", "The heart shows 3 life. Three damage defeats this ally. Surviving allies clear their damage at the end of the turn.", 80, 90, 16, 6],
      ["Printing", "ReC-SKY identifies the set. 027 is the collector number. Use these to find this printing.", 4, 95, 37, 5],
    ],
  },
};
