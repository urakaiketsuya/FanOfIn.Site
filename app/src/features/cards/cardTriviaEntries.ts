interface TriviaSource {
  label: string;
  url: string;
}

interface CardTriviaEntry {
  text: string;
  sources: readonly TriviaSource[];
}

const sanguo = {
  label: "Grand Archive lore",
  url: "https://www.gatcg.com/article/mortal-ambition-sanguo",
};
const igniteFate = {
  label: "Grand Archive lore",
  url: "https://www.gatcg.com/article/kongming-i-ignite-fate",
};
const crimsonVein = {
  label: "Grand Archive lore",
  url: "https://www.gatcg.com/article/dante-i-crimson-vein",
};
const epicureanInstitute = {
  label: "Grand Archive lore",
  url: "https://www.gatcg.com/article/dante-ii-epicurean-institute",
};

const underland = {
  label: "Grand Archive lore",
  url: "https://www.gatcg.com/article/distorted-reflections-underland",
};
const phantomMonarchs = {
  label: "Grand Archive set story",
  url: "https://www.gatcg.com/article/phantom-monarchs-product-information",
};

function carrollChapter(book: "wonderland" | "looking-glass", chapter: number): TriviaSource {
  const isWonderland = book === "wonderland";
  const title = isWonderland ? "Wonderland" : "Through the Looking-Glass";
  const slug = isWonderland ? "alices-adventures-in-wonderland" : "through-the-looking-glass";
  return {
    label: `${title} ch. ${chapter}`,
    url: `https://standardebooks.org/ebooks/lewis-carroll/${slug}/john-tenniel/text/chapter-${chapter}`,
  };
}

function novelChapter(chapter: number): TriviaSource {
  return {
    label: `Three Kingdoms ch. ${chapter}`,
    url: `https://anthony.sogang.ac.kr/ThreeKingdoms/bc${String(chapter).padStart(3, "0")}.htm`,
  };
}

function infernoCanto(canto: number): TriviaSource {
  return {
    label: `Inferno canto ${canto}`,
    url: `https://divinacommediaonline.it/en/inferno/canto-${canto}`,
  };
}

const peachGarden = {
  text: "In Romance of the Three Kingdoms, Liu Bei, Guan Yu, and Zhang Fei swear brotherhood in a peach garden. In Sanguo, they swear sisterhood beneath cherry blossoms, an oath echoed by Oath of the Sakura.",
  sources: [novelChapter(1), sanguo],
};
const kongming = {
  text: "Kongming is the courtesy name of Zhuge Liang, the strategist who lays out a plan for three rival powers in Romance of the Three Kingdoms. Grand Archive casts Kongming as a mage who comes to Sanguo from another world.",
  sources: [
    novelChapter(38),
    { label: "Zhuge Liang biography", url: "https://ctext.org/text.pl?if=en&node=603498" },
    igniteFate,
  ],
};
const guoJia = {
  text: "Guo Jia serves as Cao Cao’s adviser in Romance of the Three Kingdoms. In Grand Archive, she is Kongming’s older sister and the Zhidian Sect’s favored candidate to fulfill its prophecy.",
  sources: [novelChapter(33), igniteFate],
};
const diaoChan = {
  text: "In Romance of the Three Kingdoms, Diao Chan helps Wang Yun drive a wedge between Dong Zhuo and Lü Bu. Wang Yun promises her to Lü Bu before offering her to Dong Zhuo.",
  sources: [novelChapter(8)],
};
const guandu = {
  text: "In Romance of the Three Kingdoms, Cao Cao defeats Yuan Shao at Guandu after striking his grain depot. In Sanguo, the two have been rivals since childhood.",
  sources: [novelChapter(30), sanguo],
};
const dante = {
  text: "Dante Alighieri makes himself the pilgrim in Inferno. His journey begins in a dark wood, where he meets the poet Virgil. In Grand Archive, Dante and Virgil are childhood friends who grew up in District 01.",
  sources: [infernoCanto(1), crimsonVein],
};

const alice = {
  text: "Lewis Carroll’s Alice follows a White Rabbit underground into Wonderland. In Through the Looking-Glass, she starts as a pawn and becomes a queen when she reaches the eighth square.",
  sources: [carrollChapter("wonderland", 1), carrollChapter("looking-glass", 9)],
};
const jabberwocky = {
  text: "Alice finds the poem Jabberwocky printed backward and holds it up to a mirror to read it. The poem names the Jabberwock, the Jubjub bird, and the frumious Bandersnatch.",
  sources: [carrollChapter("looking-glass", 1)],
};
const lookingGlass = {
  text: "In Carroll’s sequel, the mirror above Alice’s fireplace softens like mist so she can climb through. In Underland, the Looking Glass opens a passage between two parallel worlds.",
  sources: [carrollChapter("looking-glass", 1), underland],
};
const teaParty = {
  text: "The Hatter, March Hare, and Dormouse share a tea table. The Hatter says Time stopped cooperating with him, so it is always six o’clock and they keep moving around the table to find clean cups.",
  sources: [carrollChapter("wonderland", 7)],
};
const queenOfHearts = {
  text: "Carroll’s Queen of Hearts orders executions during a croquet match played with flamingos for mallets and hedgehogs for balls. Grand Archive gives its Queen of Hearts a palace beyond a rose maze.",
  sources: [carrollChapter("wonderland", 8), underland],
};
const tweedles = {
  text: "Tweedledum and Tweedledee prepare to fight over a broken rattle. A huge crow frightens them both away before the battle starts.",
  sources: [carrollChapter("looking-glass", 4)],
};

export const cardTrivia: Readonly<Partial<Record<string, CardTriviaEntry>>> = {
  "acheron-express-officer": {
    text: "The Acheron is the river where Dante meets Charon. The ferryman carries the dead across and objects when he sees that Dante is still alive.",
    sources: [infernoCanto(3)],
  },
  "alice-distorted-queen": alice,
  "alice-golden-queen": alice,
  "alice-phantom-monarch": alice,
  "alice-trifles-royalty": alice,
  "alice-whims-monarch": alice,
  "bandersnatch-frumious-foe": jabberwocky,
  "bill-chimney-sweep": {
    text: "When the White Rabbit finds Alice stuck inside his house, Bill the Lizard is sent down the chimney. Alice kicks him back out before he reaches the bottom.",
    sources: [carrollChapter("wonderland", 4)],
  },
  "cao-cao-aspirant-of-chaos": guandu,
  "chamber-of-reflections": lookingGlass,
  "chateau-de-coeurs": queenOfHearts,
  "cheshire-cat-impish-grin": {
    text: "The Cheshire Cat disappears from the tail up and leaves its grin behind. Alice has seen cats without grins before, but a grin without a cat is new to her.",
    sources: [carrollChapter("wonderland", 6)],
  },
  "chrysalis-hazy-caterpillar": {
    text: "Alice meets the Caterpillar on a mushroom. He tells her that one side will make her taller and the other shorter, leaving her to work out what counts as a side on a round mushroom.",
    sources: [carrollChapter("wonderland", 5)],
  },
  "dante-aenean-initiate": {
    text: "Before entering Hell, Dante doubts he is worthy to follow Aeneas, the hero who visits the underworld in Virgil’s Aeneid. In Grand Archive, Aenean is the name of both the disorder Dante lives with and the spells he seeks.",
    sources: [infernoCanto(2), epicureanInstitute],
  },
  "dante-hematic-overdrive": dante,
  "dante-hemomancer": dante,
  "dante-prodigal-swain": dante,
  "diao-chan-dreaming-wish": diaoChan,
  "diao-chan-enchantress": diaoChan,
  "diao-chan-idyll-corsage": diaoChan,
  "divine-comedy": {
    text: "Dante’s mastery shares its name with the poem that begins with Inferno and continues through Purgatorio and Paradiso. Inferno ends with Dante and Virgil emerging from Hell and seeing the stars again.",
    sources: [infernoCanto(34)],
  },
  "dormouse-informant": {
    text: "At the tea party, the sleepy Dormouse tells a story about three sisters who live at the bottom of a well and live on treacle.",
    sources: [carrollChapter("wonderland", 7)],
  },
  "duchess-six-of-hearts": {
    text: "The Duchess hands Alice a baby in a kitchen full of pepper. Once Alice carries it outside, it turns into a pig.",
    sources: [carrollChapter("wonderland", 6)],
  },
  "epicurean-institute": {
    text: "In Inferno, Virgil points out the fiery tombs of Epicurus and his followers in Dis. Grand Archive’s Epicurean Institute is where Dr. Beatrice Othniel treats Dante for Aenean Disorder.",
    sources: [infernoCanto(10), epicureanInstitute],
  },
  "forese-fervid-cantor": {
    text: "In Purgatorio, Dante recognizes his old friend Forese Donati by his voice. Forese is among the souls on the terrace of gluttony, who sing a psalm as they endure hunger and thirst. The scene gives the card’s title, Fervid Cantor, a literary echo.",
    sources: [
      { label: "Purgatorio canto 23", url: "https://dante.princeton.edu/cgi-bin/dante/DispSummaryByTitOrId.pl?INP_TITLE=S+Purg+XXIII" },
    ],
  },
  "froglet-footman": {
    text: "A Fish-Footman delivers the Queen’s croquet invitation to a Frog-Footman at the Duchess’s door. The two bow so low that their curls get tangled.",
    sources: [carrollChapter("wonderland", 6)],
  },
  "guan-yu-prime-exemplar": peachGarden,
  "guo-jia-blessed-scion": guoJia,
  "guo-jia-chosen-disciple": guoJia,
  "guo-jia-heavens-favored": guoJia,
  "humpty-dumpty-fates-fall": {
    text: "Humpty Dumpty explains some of the strange words in Jabberwocky to Alice while sitting on his wall. A heavy crash follows after she walks away.",
    sources: [carrollChapter("looking-glass", 6), carrollChapter("looking-glass", 7)],
  },
  "jabberwocky-calamitys-call": jabberwocky,
  "jubjub-bird-mimsy-ghast": jabberwocky,
  "judas-claret-intercessor": {
    text: "Dante places Judas Iscariot at the very bottom of Hell. Lucifer chews him in his central mouth, with Brutus and Cassius in the other two.",
    sources: [infernoCanto(34)],
  },
  "kongming-ascetic-vice": kongming,
  "kongming-erudite-strategist": kongming,
  "kongming-fel-eidolon": kongming,
  "kongming-wayward-maven": kongming,
  "liu-bei-oathkeeper": peachGarden,
  "lucia-reclaimed-blight": {
    text: "In Inferno, Lucia urges Beatrice to help Dante, and Beatrice sends Virgil to guide him. Grand Archive’s Lucia is a child Dante finds, and her card reduces the cost of his activated abilities.",
    sources: [
      infernoCanto(2),
      { label: "Grand Archive lore", url: "https://www.gatcg.com/article/casella-the-weight-of-looking-up" },
    ],
  },
  "lu-bu-indomitable-titan": {
    text: "At Hulao Pass in Romance of the Three Kingdoms, Zhang Fei takes on Lü Bu first, then Guan Yu and Liu Bei join the fight. All three sworn brothers fight him together before he withdraws.",
    sources: [novelChapter(5)],
  },
  "mad-hatter-morose-heritor": teaParty,
  "mad-tea-party": teaParty,
  "march-hare-mottled-host": teaParty,
  "mary-ann-maladroit-maid": {
    text: "The White Rabbit mistakes Alice for his housemaid Mary Ann and sends her to fetch his gloves and fan. Alice finds a bottle in his house and grows until she fills the room.",
    sources: [carrollChapter("wonderland", 4)],
  },
  "memento-pocketwatch": {
    text: "Alice has never seen a rabbit with a waistcoat pocket or a watch to take out of it. That sight sends her after the White Rabbit and down the rabbit hole.",
    sources: [carrollChapter("wonderland", 1)],
  },
  "nether-dodobird": {
    text: "The Dodo proposes a Caucus-race to dry everyone off. With no clear starting point or finish, he declares that everyone has won and must have a prize.",
    sources: [carrollChapter("wonderland", 3)],
  },
  "oath-of-the-sakura": peachGarden,
  "off-with-her-head": queenOfHearts,
  "oneiric-key": {
    text: "Alice finds a tiny golden key on a glass table. It opens a low door onto a beautiful garden, but she is too large to fit through it.",
    sources: [carrollChapter("wonderland", 1)],
  },
  "peppered-chef": {
    text: "The Duchess’s cook puts so much pepper in the soup that nearly everyone in the kitchen sneezes. The Cheshire Cat sits grinning by the fire.",
    sources: [carrollChapter("wonderland", 6)],
  },
  "plage-aux-homards": {
    text: "The card’s French name means “Lobster Beach.” In Wonderland, the Gryphon and Mock Turtle demonstrate the Lobster Quadrille, a dance that involves tossing lobsters out to sea.",
    sources: [carrollChapter("wonderland", 10)],
  },
  "plutus-fortunes-favor": {
    text: "Plutus guards the fourth circle, where hoarders and spendthrifts shove heavy weights into one another. In the same canto, Virgil explains how Fortune moves wealth from one person to another.",
    sources: [infernoCanto(7)],
  },
  "quadrilles-gryphon": {
    text: "The Gryphon and Mock Turtle show Alice how to dance the Lobster Quadrille. In their description, the dancers fling their lobster partners into the sea and swim after them.",
    sources: [carrollChapter("wonderland", 10)],
  },
  "queens-cinderhog": {
    text: "At the Queen’s croquet match, the balls are live hedgehogs. Alice’s keeps unrolling and wandering away while she tries to aim her flamingo mallet.",
    sources: [carrollChapter("wonderland", 8)],
  },
  "sinon-babelias-companion": {
    text: "Sinon is the Greek who deceived the Trojans about the wooden horse. Dante finds him among the falsifiers, feverish and trading insults with the counterfeiter Master Adam.",
    sources: [infernoCanto(30)],
  },
  "sun-quan-sealbearer": {
    text: "The novel has Sun Quan’s father, Sun Jian, discover the Imperial Seal in a palace well. In Sanguo, his father passes him the seal, and Sun Quan learns what leaving the throne empty could do to his world.",
    sources: [novelChapter(6), sanguo],
  },
  "the-looking-glass": lookingGlass,
  "tower-of-dis": {
    text: "Dante and Virgil reach the fortified city of Dis by crossing the Styx. Its towers glow red from the fires within, and fallen angels shut the gates against Virgil.",
    sources: [infernoCanto(8)],
  },
  "treacle-drowned-mouse": {
    text: "The Dormouse’s three sisters live in a treacle well. When Alice asks how they could draw treacle, the Hatter replies that they can draw it just as they would draw water.",
    sources: [carrollChapter("wonderland", 7)],
  },
  "tweedledee-contrarian-poet": tweedles,
  "tweedledum-rattled-dancer": tweedles,
  "verita-queen-of-hearts": queenOfHearts,
  "virgil-altered-future": {
    text: "The Roman poet Virgil, author of the Aeneid, guides Dante through Hell at Beatrice’s request. In Grand Archive, Virgil helps his childhood friend Dante get treatment at Beatrice’s Epicurean Institute.",
    sources: [infernoCanto(1), infernoCanto(2), epicureanInstitute],
  },
  "vorpal-sword": {
    text: "In Jabberwocky, the hero slays the Jabberwock with a vorpal blade. Phantom Monarchs gives the Vorpal Sword another role in its story, where the Looking Glass must be shattered.",
    sources: [carrollChapter("looking-glass", 1), phantomMonarchs],
  },
  "wool-brook": {
    text: "In Through the Looking-Glass, the White Queen becomes a Sheep in a shop full of goods. The scene shifts to a boat, where the Sheep knits while Alice rows among the rushes.",
    sources: [carrollChapter("looking-glass", 5), underland],
  },
  "yuan-shao-crown-general": guandu,
  "zhang-fei-spirited-steel": peachGarden,
  "zhang-jiao-way-of-peace": {
    text: "The novel’s Zhang Jiao receives a book called the Way of Peace, treats the sick, and leads the Yellow Turban uprising. Grand Archive gives its healer the Luopan and reimagines her rebels as the Golden Sashes.",
    sources: [novelChapter(1), sanguo],
  },
};
