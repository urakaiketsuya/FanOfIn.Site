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

export const cardTrivia: Readonly<Partial<Record<string, CardTriviaEntry>>> = {
  "acheron-express-officer": {
    text: "The Acheron is the river where Dante meets Charon. The ferryman carries the dead across and objects when he sees that Dante is still alive.",
    sources: [infernoCanto(3)],
  },
  "cao-cao-aspirant-of-chaos": guandu,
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
  "guan-yu-prime-exemplar": peachGarden,
  "guo-jia-blessed-scion": guoJia,
  "guo-jia-chosen-disciple": guoJia,
  "guo-jia-heavens-favored": guoJia,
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
  "oath-of-the-sakura": peachGarden,
  "plutus-fortunes-favor": {
    text: "Plutus guards the fourth circle, where hoarders and spendthrifts shove heavy weights into one another. In the same canto, Virgil explains how Fortune moves wealth from one person to another.",
    sources: [infernoCanto(7)],
  },
  "sinon-babelias-companion": {
    text: "Sinon is the Greek who deceived the Trojans about the wooden horse. Dante finds him among the falsifiers, feverish and trading insults with the counterfeiter Master Adam.",
    sources: [infernoCanto(30)],
  },
  "sun-quan-sealbearer": {
    text: "The novel has Sun Quan’s father, Sun Jian, discover the Imperial Seal in a palace well. In Sanguo, his father passes him the seal, and Sun Quan learns what leaving the throne empty could do to his world.",
    sources: [novelChapter(6), sanguo],
  },
  "tower-of-dis": {
    text: "Dante and Virgil reach the fortified city of Dis by crossing the Styx. Its towers glow red from the fires within, and fallen angels shut the gates against Virgil.",
    sources: [infernoCanto(8)],
  },
  "virgil-altered-future": {
    text: "The Roman poet Virgil, author of the Aeneid, guides Dante through Hell at Beatrice’s request. In Grand Archive, Virgil helps his childhood friend Dante get treatment at Beatrice’s Epicurean Institute.",
    sources: [infernoCanto(1), infernoCanto(2), epicureanInstitute],
  },
  "yuan-shao-crown-general": guandu,
  "zhang-fei-spirited-steel": peachGarden,
  "zhang-jiao-way-of-peace": {
    text: "The novel’s Zhang Jiao receives a book called the Way of Peace, treats the sick, and leads the Yellow Turban uprising. Grand Archive gives its healer the Luopan and reimagines her rebels as the Golden Sashes.",
    sources: [novelChapter(1), sanguo],
  },
};
