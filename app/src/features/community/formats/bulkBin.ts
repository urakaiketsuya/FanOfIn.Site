export const bulkBin = {
  name: "Bulk Bin",
  path: "/community/formats/bulk-bin",
  description: "A low-power Grand Archive fan format that gives lesser-played cards a chance to shine.",
  source: "https://docs.google.com/document/d/1X840i99u0gIVDm2szz0Mh0SOxRzZofOqBYusrgskg94/edit?tab=t.0",
  cover: "Arisanna, Herbalist Prodigy",
};

export const constructionRules = [
  ["Main Deck", "45 cards minimum"],
  ["Copies per card", "Up to 3"],
  ["Material Deck", "10 cards maximum"],
  ["Sideboard", "9 points maximum"],
  ["Basic elements", "Common or Uncommon"],
  ["Advanced elements", "Up to Rare"],
  ["Proxia’s Vault", "Legal"],
];

export const bannedCard = "Razorgale Calling";
export const restrictedCard = "Polaris, Twinkling Cauldron";
export const watchlist = [
  "Waterfall Veiler",
  "Current Groover",
  "Dynastic Whirlpool",
  "Nico, Rapture's Embrace",
  "Polkhawk, Boisterous Riot",
  "Vanitas, Obliviate Schemer",
];

const champions = {
  Arisanna: bulkBin.cover,
  Beatrice: "Beatrice, Program Architect",
  Ciel: "Ciel, Loyal Valet",
  Diana: "Diana, Keen Huntress",
  "Diao Chan": "Diao Chan, Enchantress",
  Jin: "Jin, Fate Defiant",
  Kongming: "Kongming, Wayward Maven",
  Lorraine: "Lorraine, Wandering Warrior",
  Rai: "Rai, Spellcrafter",
  Silvie: "Silvie, Wilds Whisperer",
  Toni: "Toni",
  Zander: "Zander, Prepared Scout",
};

type Element = "Fire" | "Water" | "Wind";

const decks: Record<Element, [title: string, champion: keyof typeof champions, id: string][]> = {
  Fire: [
    ["Fire Astra Arisanna", "Arisanna", "gXmYCn2PncpFvt2CXPJD"],
    ["Fire Umbra Ciel", "Ciel", "KrTKrOjxSKYpZMFs9Uv5"],
    ["Fire Aggro Silvie", "Silvie", "sw9YPy6PFdlnEvjuCok3"],
    ["Fire Arcane Rai", "Rai", "R3BgazmEeGwzohlrZOph"],
    ["Fire Tera Kongming", "Kongming", "x0qyquio92fq7cmWAeb9"],
    ["Fiery Swing Ciel", "Ciel", "WdHc4RzIswhtCjjeIm7v"],
    ["Fire Aggro Diana", "Diana", "RcFjCchA5BE8STDoNC6L"],
    ["Fire Luxem Zander", "Zander", "4rp2h4gCybgEFOjRJi0j"],
    ["Fiery Momentum Lorraine", "Lorraine", "l2cN14OcJ1uCaV9fmheo"],
  ],
  Water: [
    ["Silvie Wallies", "Silvie", "4y20WeeuS5leii0hDOT8"],
    ["Diao Chan Fractals", "Diao Chan", "wMOEywM4s2swBV816d0c"],
    ["Water Zander Mill", "Zander", "pglGvaw5nrZCvIGhiNa1"],
    ["Water Tera Kongming", "Kongming", "ykARNSIdx48UpXxuGB44"],
    ["Water Domain Toni", "Toni", "2fLHJ5glJclufnhIvqG7"],
    ["Water Arcane Lorraine", "Lorraine", "LiUK4iB9Avkn2Fx55baW"],
    ["Water Umbra Diana", "Diana", "xpOedEWOMuItrTSGN5ZY"],
    ["Water Exia Mill Jin", "Jin", "P0wWcFBu6hr4mYJ7SmNV"],
  ],
  Wind: [
    ["Wind Luxem Zander", "Zander", "u0h9dJdmYXuO0hFRt3QG"],
    ["Wind Arcane Rai", "Rai", "7flZQqXTLeT46gcFNtAd"],
    ["Wind Slimes Silvie", "Silvie", "hBLvBARqBSY3vwjhzUAe"],
    ["Wind Allies Lorraine", "Lorraine", "Bb9dDjslmXtJQavPy3od"],
    ["Wind Automaton Lorraine", "Lorraine", "jy92jGeTojMYznzr3oH7"],
    ["Wind Neos Beatrice", "Beatrice", "yEnwirjzVnip1gBRdjBI"],
    ["Wind Astra Arisanna", "Arisanna", "uVtqHaXJnZcachXoxGr2"],
    ["Wind Allies Ciel", "Ciel", "rY6kB1Tvu7IExtc4eqsn"],
    ["Wind Umbra Curse Diana", "Diana", "auiHOP5Xm7DHdWu8XSiu"],
    ["Wind Umbra Galebind Diana", "Diana", "UxCTpQSP982O2EEu9ESx"],
  ],
};

export const exampleDeckGroups = Object.entries(decks).map(([element, entries]) => ({
  element,
  decks: entries.map(([title, champion, id]) => ({
    title,
    champion: champions[champion],
    url: `https://build-v2.silvie.org/@404Bassics/${id}`,
  })),
}));
