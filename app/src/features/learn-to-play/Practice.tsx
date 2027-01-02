import { useLayoutEffect, useReducer, useRef } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { examples } from "./cards";
import { beatriceMemory, cards, combatBoard, type AttackTarget, isSecondTurn, opponentBoard, play, reserveCost, songBoard, start, type CardId, type Turn } from "./practiceTurn";

const guide = {
  roll: ["Roll for first turn", "High roll goes first. This example uses a preset roll so you can practice going second."],
  order: ["Beatrice goes first", "Beatrice rolled 5 and you rolled 3. Now reveal both level 0 champions together."],
  spirits: ["Both Spirits enter", "Spirit of Wind and Spirit of Water each say “On Enter: Draw seven cards.”"],
  dealt: ["Both players have seven cards", "Find Gusty Fan in your hand. Beatrice starts the first turn."],
  firstTurn: ["Beatrice’s first turn", "Beatrice goes first, so she skips her draw and starts her main phase with seven cards."],
  announce: ["DisCorp Retainer · 0 of 3 paid", "Beatrice reveals her ally. The yellow 3 means she must reserve three other cards from her hand."],
  reserveOne: ["DisCorp Retainer · 1 of 3 paid", "The first card moves face down into memory. Five cards remain in her hand."],
  reserveTwo: ["DisCorp Retainer · 2 of 3 paid", "The second card joins the first in memory. She still owes one reserve."],
  reserveThree: ["DisCorp Retainer · 3 of 3 paid", "The cost is paid. Both players pass without responding, so the ally can resolve."],
  entered: ["DisCorp Retainer enters", "Her ally is on the field. The three payment cards stay in memory. Beatrice ends her turn and you draw one."],
  ally: ["Play Gusty Fan", "Spirit of Wind lets you play Wind cards. Select Gusty Fan from your hand."],
  allyPay: ["Pay 3 reserve", "Choose three other cards. One will be banished at random when you level up next turn."],
  pass: ["Gusty Fan enters", "Leave your ally awake and pass. Your three payment cards stay in memory."],
  wake: ["Beatrice’s second turn", "Her cards are already awake. The three cards she reserved for DisCorp Retainer are still in memory."],
  reveal: ["Materialize Beatrice", "Beatrice reveals her level 1 champion from the material deck. The blue 1 costs one random card from memory."],
  paid: ["Memory cost paid", "One card turned face up in banishment. The other two stay in memory while the champion resolves."],
  leveled: ["Beatrice reaches level 1", "Beatrice covers Spirit of Water. She chooses not to compile any Programs. Now she can recollect both remaining cards."],
  recollected: ["Two cards returned", "Recollection brought her hand from three to five. Her draw for the turn is still to come."],
  drawn: ["Six cards in hand", "Beatrice drew one from her main deck. She passes through her main and end phases without attacking."],
  level: ["Your second turn", "Spirit of Wind and Gusty Fan are awake. The three cards you reserved for Gusty Fan are still in memory."],
  casellaReveal: ["Materialize Casella", "The blue 1 on Casella means you must banish one random card from memory to level up."],
  casellaPaid: ["Memory cost paid", "Your banished card is face up. Two cards remain in memory. Both players pass, so Casella can enter."],
  casellaEntered: ["Casella reaches level 1", "Casella enters over Spirit of Wind. Her On Enter ability gives you Empower 2. Use her inherited ability to take two aria counters instead."],
  casellaAria: ["Two aria counters", "The counters stay on Casella. Recollect the two cards left in memory to bring your hand from four to six."],
  casellaRecollected: ["Six cards in hand", "Both cards returned from memory. Now draw one new card from your main deck."],
  play: ["You drew Opening Refrain", "Your hand is back to seven. Play Opening Refrain in your main phase."],
  reserve: ["Pay 2 reserve", "Choose two cards from your hand to place face down in memory."],
  resolve: ["Resolve Opening Refrain", "Activating this Melody gave Gusty Fan +2 power. First, draw the top card of your main deck into memory."],
  sing: ["Casella sings", "Opening Refrain’s Casella bonus lets you copy a Song and activate the copy. You have two aria counters."],
  songs: ["Choose Chromatic", "Look through your private Song deck. For this turn, choose Chromatic to help Gusty Fan."],
  chromatic: ["Pay for Chromatic", "The two pips on Casella’s die are your two aria counters. Remove both to activate the copy targeting Gusty Fan."],
  premiere: ["Chromatic’s Premiere", "The original Song is now face up. Its first activation lets you put a buff counter on Gusty Fan, your Wind ally."],
  protect: ["Resolve Chromatic", "The buff raises Gusty Fan to 5 power. Resolve the copy to prevent the next 3 damage to Gusty Fan this turn."],
  attack: ["Choose Gusty Fan’s target", "Gusty Fan has 5 power. Attack the champion to deal damage directly, or attack the ally to see Chromatic prevent retaliation damage."],
  declared: ["Attack declared", "Gusty Fan rests to attack. Both players pass before retaliation. No damage has been dealt yet."],
  retaliation: ["Beatrice can’t retaliate", "Beatrice has no power stat. DisCorp Retainer isn’t defending this attack, so it can’t retaliate for her."],
  end: ["Beatrice takes 5 damage", "Gusty Fan took no damage. All 3 points of Chromatic’s prevention expire at the end of this turn."],
  opponent: ["Beatrice plays Simple Bot", "Beatrice skips materialization and draws to seven. She reserves two for Simple Bot. With six cards in hand and memory combined, she draws one more into memory."],
  recollect: ["Recollection", "Beatrice ends her turn. Gusty Fan woke up and you skipped materialization. Return all three cards to your hand."],
  done: ["Memory returned", "You got both payment cards back, plus another Gusty Fan from Opening Refrain. Your draw phase is next."],
};

const chromatic = { name: "Chromatic", slug: "chromatic", cost: 2 };
const songs = [
  chromatic,
  { name: "Skyward Requiem", slug: "skyward-requiem", cost: 1 },
  { name: "Let My Thunder Be Heard", slug: "let-my-thunder-be-heard", cost: 3, image: "let-my-thunder-be-heard-rec-sky.jpg" },
  { name: "Aiss Yustera", slug: "aiss-yustera", cost: 5 },
];

function Die({ value, tone }: { value: 1 | 2 | 3 | 5; tone: "violet" | "green" }) {
  const pips = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 5: [0, 2, 4, 6, 8] }[value];
  return <span aria-hidden="true" className={`grid size-full grid-cols-3 grid-rows-3 place-items-center rounded-lg border-2 border-white p-0.5 shadow-[0_3px_0_#17172b,0_5px_8px_#0008] ${tone === "violet" ? "bg-violet-700" : "bg-emerald-800"}`}>
    {pips.map(pip => <span key={pip} className="aspect-square w-4/5 rounded-full bg-white"
      style={{ gridRow: Math.floor(pip / 3) + 1, gridColumn: pip % 3 + 1 }} />)}
  </span>;
}

function CounterDie({ value }: { value: 1 | 2 }) {
  return <span className="absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2">
    <Die value={value} tone={value === 2 ? "violet" : "green"} />
  </span>;
}

function SongDeck({ choose }: { choose: () => void }) {
  return <section aria-label="Song deck" className="rounded-xl border border-ctp-mauve/40 bg-ctp-mauve/10 p-2">
    <h3 className="mb-2 text-sm font-semibold">Song deck · 4 face down</h3>
    <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
      {songs.map(song => <div key={song.slug} className="mx-auto w-full max-w-32 text-center">
        {song === chromatic ? <Button variant="primary" onClick={choose} aria-label="Choose Chromatic" className="block w-full !p-1">
          <Face card={song} /><span className="block py-1">Choose · {song.cost} aria</span>
        </Button> : <><Face card={song} /><p className="mt-1 text-sm">{song.cost} aria</p></>}
        <Details card={song} />
      </div>)}
    </div>
  </section>;
}

function Face({ card }: { card: { name: string; slug: string; image?: string } }) {
  return <div className="pointer-events-none">
    <CardArtTile card={undefined} name={card.name} imagePath={`/images/spoilers/${card.image ?? card.slug + ".webp"}`} loading="eager" />
  </div>;
}

function Back({ label }: { label: string }) {
  return <div role="img" aria-label={label} className="grid aspect-[5/7] w-full place-items-center rounded-md border-2 border-slate-950 bg-[radial-gradient(ellipse,#365388,#101932)] shadow-md ring-1 ring-inset ring-amber-200/70">
    <span aria-hidden="true" className="grid aspect-square w-1/2 rotate-45 place-items-center border border-amber-200/80 text-amber-100">✧</span>
  </div>;
}

function Details({ card }: { card: { name: string; slug: string } }) {
  return <Link to={`/cards/${card.slug}`} className="flex min-h-control items-center justify-center rounded text-center text-xs font-semibold text-ctp-blue hover:underline focus-visible:outline-2 [overflow-wrap:anywhere]">{card.name}</Link>;
}

const wind = { name: "Spirit of Wind", slug: "spirit-of-wind" };
const water = { name: "Spirit of Water", slug: "spirit-of-water" };
const retainer = { name: "DisCorp Retainer", slug: "discorp-retainer" };
const beatrice = { name: "Beatrice, Program Architect", slug: "beatrice-program-architect" };
const bot = { name: "Simple Bot", slug: "simple-bot" };

function HiddenCards({ count, zone, expanded }: { count: number; zone: string; expanded: boolean }) {
  return <div className="flex items-center gap-2">
    {zone} · {count}
    <div data-zone={zone} className={expanded ? "flex min-h-11 gap-1" : "flex -space-x-2"}>
      {Array.from({ length: count }, (_, i) => <div className={expanded ? "w-7 sm:w-9" : "w-5"} key={i}>
        <Back label={`Beatrice’s ${zone} card ${i + 1}`} />
      </div>)}
    </div>
  </div>;
}

const setupActions = {
  roll: "Roll both dice",
  order: "Reveal both Spirits",
  spirits: "Draw 7 cards each",
  dealt: "Begin Beatrice’s turn",
};

function Opening({ phase, hand, advance }: {
  phase: keyof typeof setupActions;
  hand: CardId[];
  advance: () => void;
}) {
  const board = useRef<HTMLDivElement>(null);
  const revealed = phase === "spirits" || phase === "dealt";
  const dealt = phase === "dealt";
  useLayoutEffect(() => {
    if (!board.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (phase === "order") {
      board.current.querySelectorAll("[data-roll]").forEach(die => die.animate([
        { transform: "translateY(-12px) rotate(-180deg)" }, { transform: "none" },
      ], { duration: 420, easing: "ease-out" }));
    }
    if (phase === "dealt") {
      // Deal matching positions on both sides on the same beat.
      board.current.querySelectorAll("[data-opening-hand]").forEach(row => {
        Array.from(row.children).forEach((card, index) => card.animate([
          { opacity: 0, transform: "translateY(-12px) scale(.7)" }, { opacity: 1, transform: "none" },
        ], { duration: 260, delay: 70 * index, fill: "backwards", easing: "ease-out" }));
      });
    }
  }, [phase]);

  return <div ref={board} className="space-y-3 rounded-2xl border border-ctp-surface1 bg-ctp-mantle p-2 sm:p-5">
    <div className="grid grid-cols-2 gap-3 text-center text-sm font-semibold">
      {([["You · Casella", wind, 3], ["Beatrice", water, 5]] as const).map(([player, spirit, roll]) =>
        <div key={player} className="flex flex-col items-center gap-2 rounded-xl bg-ctp-base p-2">
          <p>{player}</p>
          {revealed ? <div className={dealt ? "w-16" : "w-28"}>
            <Face card={spirit} /><Details card={spirit} />
          </div> : phase === "order" ? <>
            <div data-roll className="my-3 size-14"><Die value={roll} tone={roll === 3 ? "green" : "violet"} /></div>
            <p>Rolled {roll}</p>
          </> : <div className="my-2 w-16"><Back label={player + " · unrevealed Spirit"} /></div>}
        </div>)}
    </div>
    {dealt && <>
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-lg bg-ctp-mauve/10 p-2">
        <h3 className="text-sm font-semibold">Beatrice’s hand · 7</h3>
        <div data-opening-hand className="flex gap-1">
          {Array.from({ length: opponentBoard(phase).hand }, (_, index) => <div key={index} className="w-5 sm:w-7">
            <Back label={`Beatrice’s hand card ${index + 1}`} />
          </div>)}
        </div>
      </div>
      <h3 className="text-sm font-semibold">Your hand · {hand.length}</h3>
      <div data-opening-hand className="grid grid-cols-4 gap-1 sm:grid-cols-7 sm:gap-2">
        {hand.map(id => <div key={id}><Face card={cards[id]} /><Details card={cards[id]} /></div>)}
      </div>
    </>}
    <Button className="w-full" variant="primary" onClick={advance}>{setupActions[phase]}</Button>
  </div>;
}

function Opponent({ phase, opponentBanishment, target }: Pick<Turn, "phase" | "opponentBanishment" | "target">) {
  const banished = opponentBanishment === undefined ? undefined : beatriceMemory[opponentBanishment];
  const pendingChampion = phase === "reveal" || phase === "paid";
  const board = opponentBoard(phase, target);
  const expanded = isSecondTurn(phase) || phase === "firstTurn" || board.onStack || phase === "entered";
  const field = [board.leveled ? beatrice : water];
  if (board.retainer) field.push(retainer);
  if (board.bot) field.push(bot);
  return <section aria-label="Opponent’s playmat" className="rounded-xl border border-ctp-mauve/40 bg-ctp-mauve/10 p-2 text-center text-xs font-semibold">
    <div className={expanded ? "flex flex-col items-center gap-1" : "flex items-center justify-between gap-1"}>
      <span className="text-ctp-mauve">Beatrice · Re:Collection</span>
      <HiddenCards expanded={expanded} zone="Hand" count={board.hand} />
    </div>
    <div className="my-1 flex justify-center rounded-md border border-dashed border-ctp-mauve/50 py-1">
      <HiddenCards expanded={expanded} zone="Memory" count={board.memory} />
    </div>
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_4rem] items-center gap-1 sm:grid-cols-[7rem_minmax(0,1fr)_7rem]">
      <div className="flex flex-col items-center gap-1">
        <div className="rounded border border-dashed border-ctp-overlay0 p-1">
          Graveyard
          {combatBoard(phase, target).defeated && <>
            <div className="mx-auto w-12"><Face card={retainer} /></div>
            <Details card={retainer} />
          </>}
        </div>
        <div data-main className="w-8"><Back label="Beatrice’s main deck" /></div>
        Main deck
        <div className="w-full rounded border border-dashed border-ctp-overlay0 py-1">
          Banishment
          {banished && <>
            <div data-banished className="mx-auto mt-1 grid h-12 w-full place-items-center">
              <div className="w-12 -translate-y-[14.28%] rotate-90"><Face card={banished} /></div>
            </div>
            <Details card={banished} />
          </>}
        </div>
      </div>
      <div>
        {expanded && <p className="mb-1 text-ctp-mauve">Field</p>}
        <div className="flex flex-wrap justify-center gap-1">
          {field.map(card => <div key={card.slug} className="min-w-0 max-w-20 basis-[47%] sm:flex-1">
            <div data-entered={card === retainer || undefined} data-leveled={card === beatrice || undefined} className="relative mx-auto max-w-14">
              {card === beatrice && <div aria-hidden="true" className="absolute -left-1 -top-1 w-full"><Face card={water} /></div>}
              <Face card={card} />
            </div>
            <Details card={card} />
          </div>)}
        </div>
        <p>{board.damage} damage · {board.leveled ? 19 : 15} life</p>
      </div>
      <div><div className="mx-auto mb-1 w-8"><Back label="Beatrice’s material deck" /></div>Material deck</div>
    </div>
    {(board.onStack || pendingChampion) && <div className="mt-2 flex items-center justify-center gap-3 rounded-lg border border-ctp-mauve/50 bg-ctp-base/60 p-2">
      <div data-announced className="w-16"><Face card={pendingChampion ? beatrice : retainer} /></div>
      <div><p className="text-ctp-mauve">{phase === "reveal" ? "Material deck" : "Stack"}</p><Details card={pendingChampion ? beatrice : retainer} /></div>
    </div>}
  </section>;
}

function Combat({ phase, target, choose }: Pick<Turn, "phase" | "target"> & { choose: (target: AttackTarget) => void }) {
  const combat = combatBoard(phase, target);
  const rested = "rotate-90 scale-[0.7] motion-safe:transition-transform";
  return <section aria-label="Combat" className="rounded-xl border border-ctp-teal/40 bg-ctp-mantle p-3 text-center text-sm">
    <div className="flex items-start justify-evenly gap-2">
      <div className="min-w-0 flex-1">
        <p className="mb-2 font-semibold text-ctp-teal">Attacker</p>
        <div className="relative mx-auto max-w-20 sm:max-w-28">
          <div className={combat.fanRested ? rested : ""}><Face card={examples.ally} /></div>
          <CounterDie value={1} />
        </div>
        <Details card={examples.ally} />
        <p>5 power</p>
        <p>{combat.fanRested ? "Rested" : "Awake"}</p>
      </div>
      {(["beatrice", "retainer"] as const).map(id => {
        if (target && target !== id) return null;
        const ally = id === "retainer";
        const card = ally ? retainer : beatrice;
        const label = ally ? "DisCorp Retainer" : "Beatrice";
        return <div key={id} className="min-w-0 flex-1">
          <p className="mb-2 font-semibold text-ctp-mauve">{combat.defeated ? "Graveyard" : ally ? "Ally" : "Champion"}</p>
          <div className="mx-auto max-w-20 sm:max-w-28">
            <div className={combat.incoming && !combat.defeated ? rested : ""}><Face card={card} /></div>
          </div>
          <Details card={card} />
          <p>{ally ? "2 power · 3 life" : "19 life"}</p>
          {!target ? <Button className="mt-2 w-full" size="sm" aria-label={`Attack ${label}`} onClick={() => choose(id)}>Attack {label}</Button>
            : <p>{combat.defeated ? "Defeated" : combat.incoming ? "Rested" : ally ? "Awake" : `${combat.championDamage} damage`}</p>}
        </div>;
      })}
    </div>
    <div className="mt-3 rounded-lg bg-ctp-base p-2">
      {combat.incoming > 0 && <p className="font-semibold">{phase === "end"
        ? `2 incoming − ${combat.prevented} prevented = ${combat.fanDamage} damage to Gusty Fan`
        : "5 damage to Retainer · 2 back to Gusty Fan"}</p>}
      <p>Chromatic · {combat.protection} prevention left</p>
    </div>
  </section>;
}

export default function Practice() {
  const [{ phase, hand, memory, banished, opponentBanishment, aria, target }, dispatch] = useReducer(play, start);
  const opponent = useRef<HTMLDivElement>(null);
  const mat = useRef<HTMLDivElement>(null);
  const handRow = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef<DOMRect | null>(null);
  const cardMoves = useRef<{ from: DOMRect; target: string }[]>([]);
  const lastPhase = useRef(phase);
  const combat = combatBoard(phase, target);
  const [title, hint] = target === "retainer" && phase === "retaliation"
    ? ["DisCorp Retainer retaliates", "Beatrice chooses to rest her awake ally. Both units will deal damage at the same time, even though 5 damage will defeat the Retainer."]
    : target === "retainer" && phase === "end"
      ? ["Chromatic prevents 2 damage", "Gusty Fan dealt 5 damage to the 3-life Retainer. It goes to the graveyard. Beatrice takes no damage and Gusty Fan keeps 1 point of prevention until turn end."]
      : guide[phase];
  const song = songBoard(phase);
  const copy = phase === "chromatic" || phase === "premiere" || phase === "protect";
  const resolvingMelody = phase === "resolve" || phase === "sing" || phase === "songs";
  const cost = reserveCost(phase);
  const paid = memory.length === cost;
  const pendingCasella = phase === "casellaReveal" || phase === "casellaPaid";
  const champion = banished && !pendingCasella ? examples.champion : wind;
  const allyInPlay = pendingCasella || isSecondTurn(phase) || !!banished || phase === "pass" || phase === "level";
  const stack = copy ? chromatic : pendingCasella ? examples.champion : phase === "allyPay" ? examples.ally : examples.action;
  const earlyActions: Partial<Record<Turn["phase"], string>> = {
    firstTurn: "Reveal DisCorp Retainer", announce: "Reserve first card",
    reserveOne: "Reserve second card", reserveTwo: "Reserve third card",
    reserveThree: "Resolve DisCorp Retainer", entered: "Draw 1 card",
    wake: "Reveal Beatrice", reveal: "Banish 1 at random", paid: "Level up Beatrice",
    leveled: "Recollect 2 cards", recollected: "Draw for turn", drawn: "Start my second turn",
    sing: "Open Song deck", premiere: "Give Gusty Fan 1 buff counter", protect: "Resolve Chromatic",
    pass: "Pass to Beatrice", level: "Reveal Casella", casellaReveal: "Banish 1 at random",
    casellaPaid: "Level up Casella", casellaEntered: "Place 2 aria counters",
  };
  const earlyAction = earlyActions[phase];
  const guideByHand = phase === "casellaRecollected" || phase === "play";

  useLayoutEffect(() => {
    const from = origin.current;
    origin.current = null;
    const back = mat.current?.querySelector<HTMLElement>("[data-memory]:last-child");
    if (from && back && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const to = back.getBoundingClientRect();
      back.animate([
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) rotateY(85deg)` },
        { transform: "translate(0, 0) rotateY(0)" },
      ], { duration: 350, easing: "ease-out" });
    }
    if (lastPhase.current !== phase || from) {
      heading.current?.focus({ preventScroll: true });
      const target = isSecondTurn(phase) || opponentBoard(phase).onStack || ["firstTurn", "entered", "attack", "declared", "retaliation", "end", "opponent"].includes(phase) ? opponent.current : mat.current;
      const bounds = target?.getBoundingClientRect();
      if (bounds && (bounds.top < 80 || bounds.bottom > window.innerHeight)) target?.scrollIntoView({ block: "start" });
    }
    if (guideByHand) handRow.current?.scrollIntoView({ block: "nearest" });
    const moves = cardMoves.current;
    cardMoves.current = [];
    for (const move of moves) {
      const card = opponent.current?.querySelector<HTMLElement>(move.target);
      if (card) {
        const to = card.getBoundingClientRect();
        const { left, top, width } = phase === "play" && deck.current ? deck.current.getBoundingClientRect() : move.from;
        card.animate([
          { transformOrigin: "top left", transform: `translate(${left - to.left}px, ${top - to.top}px) scale(${width / to.width})` },
          { transform: "none" },
        ], { duration: 480, easing: "ease-out" });
      }
    }
    if ((phase === "allyPay" || phase === "reserve") && handRow.current) {
      handRow.current.scrollIntoView({ block: "nearest" });
    }
    lastPhase.current = phase;
  }, [phase, memory, guideByHand]);

  function select(id: CardId, button: HTMLButtonElement) {
    if (cost) origin.current = button.getBoundingClientRect();
    dispatch({ type: "select", id });
  }

  function track(source: string, target: string) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = opponent.current?.querySelector(source)?.getBoundingClientRect();
    if (from) cardMoves.current.push({ from, target });
  }

  function advance() {
    if (phase === "level") track("[data-player-material]", "[data-player-stack]");
    if (phase === "casellaReveal") {
      const index = Math.floor(Math.random() * memory.length);
      track(`[data-memory]:nth-child(${index + 1})`, "[data-player-banished]");
      dispatch({ type: "level", index });
      return;
    }
    if (phase === "casellaPaid") track("[data-player-stack]", "[data-player-champion]");
    if (phase === "casellaAria") {
      memory.forEach((id, i) => track(`[data-memory]:nth-child(${i + 1})`, `[data-hand-card="${id}"]`));
    }
    if (phase === "casellaRecollected") track("[data-player-deck]", '[data-hand-card="melody"]');
    if (phase === "wake") track("[data-material]", "[data-announced]");
    if (phase === "reveal") {
      const index = Math.floor(Math.random() * beatriceMemory.length);
      track(`[data-zone="Memory"] > :nth-child(${index + 1})`, "[data-banished]");
      dispatch({ type: "level", index });
      return;
    }
    if (phase === "paid") track("[data-announced]", "[data-leveled]");
    if (phase === "leveled") {
      track('[data-zone="Memory"] > :first-child', '[data-zone="Hand"] > :nth-last-child(2)');
      track('[data-zone="Memory"] > :last-child', '[data-zone="Hand"] > :last-child');
    }
    if (phase === "recollected") track("[data-main]", '[data-zone="Hand"] > :last-child');
    if (phase === "firstTurn" || opponentBoard(phase).onStack) {
      const resolving = phase === "reserveThree";
      const source = resolving ? "[data-announced]" : '[data-zone="Hand"] > :last-child';
      const target = resolving ? "[data-entered]" : phase === "firstTurn" ? "[data-announced]" : '[data-zone="Memory"] > :last-child';
      track(source, target);
    }
    dispatch({ type: "advance" });
  }
  const instructions = <div aria-live="polite" aria-atomic="true">
    <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{title}{cost > 0 && ` · ${memory.length}/${cost}`}</h2>
    <p className="text-sm leading-5 text-ctp-subtext1">{cost > 0 && paid ? "Confirm payment or undo your last pick." : hint}</p>
  </div>;

  if (phase === "roll" || phase === "order" || phase === "spirits" || phase === "dealt") {
    return <div ref={mat} className="scroll-mt-20 space-y-3">
      {instructions}
      <Opening phase={phase} hand={hand} advance={advance} />
    </div>;
  }

  return <div ref={opponent} className="scroll-mt-20 space-y-2">
    {!combat.active && <Opponent phase={phase} opponentBanishment={opponentBanishment} target={target} />}
    <div ref={mat} className="scroll-mt-20 space-y-3">
      {!guideByHand && instructions}
      {earlyAction && <Button variant="primary" onClick={advance}>{earlyAction}</Button>}
      {phase === "songs" && <SongDeck choose={() => dispatch({ type: "chooseChromatic" })} />}
      {phase === "chromatic" && <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => dispatch({ type: "payAria" })}>Remove 2 aria counters</Button>
        <Button onClick={() => dispatch({ type: "undo" })}>Back to Songs</Button>
      </div>}
      {combat.active && <Combat phase={phase} target={target} choose={id => dispatch({ type: "attack", target: id })} />}
      {phase === "declared" && <Button variant="primary" onClick={advance}>Check retaliation</Button>}
      {phase === "retaliation" && <Button variant="primary" onClick={advance}>Resolve damage</Button>}
      {phase === "end" && <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={advance}>End turn</Button>
        <Button onClick={() => dispatch({ type: "retryCombat" })}>Replay combat</Button>
      </div>}
      {phase === "opponent" && <Button variant="primary" onClick={advance}>Start my turn</Button>}
      <div className="rounded-2xl border border-ctp-teal/40 bg-gradient-to-br from-ctp-teal/15 via-ctp-mantle to-ctp-blue/10 p-2 sm:px-4">
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-start gap-x-1 gap-y-2 text-center text-xs font-semibold sm:grid-cols-[7rem_minmax(0,1fr)_7rem] sm:gap-x-4">
          {champion !== wind && <div className="col-start-1 row-start-1">
            <div className="mx-auto mb-1 w-12 sm:w-14">
              {song.faceUp ? <Face card={chromatic} /> : <Back label="Four face-down Songs" />}
            </div>
            Song deck
            {song.faceUp ? <><Details card={chromatic} /><p>1 face up</p></> : <p>4 face down</p>}
          </div>}
          <div className="col-start-1 row-start-2">
            <div data-player-material className="mx-auto mb-2 w-12 shadow-[2px_3px_0_#445273,4px_6px_0_#19243b] sm:w-14">
              <Back label="Face-down material deck" />
            </div>
            Material deck
          </div>
          <section aria-label="Field" className="col-start-2 row-span-3 row-start-1 flex h-full min-w-0 flex-col justify-center gap-2 rounded-xl border border-ctp-teal/30 bg-ctp-base/30 px-1 py-2">
            <h3 className="uppercase tracking-widest text-ctp-teal">Field</h3>
            <div className="flex justify-center gap-2 sm:gap-6">
              <div className="min-w-0 max-w-24 flex-1">
                <div className="relative">
                  {champion !== wind && <div aria-hidden="true" className="absolute -left-1 -top-1 w-full"><Face card={wind} /></div>}
                  <div data-player-champion className="relative"><Face card={champion} /></div>
                  {aria === 2 && <CounterDie value={aria} />}
                </div>
                <Details card={champion} />
                {champion !== wind && <p>{aria} aria counters</p>}
              </div>
              {allyInPlay && <div className="min-w-0 max-w-24 flex-1">
                <div className="relative">
                  <div className={combat.fanRested ? "rotate-90 scale-[0.7] motion-safe:transition-transform" : ""}><Face card={examples.ally} /></div>
                  {song.buff && <CounterDie value={1} />}
                </div>
                <Details card={examples.ally} />
                <p>{song.power} power</p>
                {song.buff && <p>1 buff counter</p>}
                {combat.fanRested && <p>Rested</p>}
              </div>}
            </div>
            {phase === "chromatic" && <div className="flex items-center justify-center gap-2 border-t border-ctp-teal/30 pt-2">
              <div className="w-12 shrink-0"><Face card={examples.action} /></div>
              <div>Resolving<Details card={examples.action} /></div>
            </div>}
            {(pendingCasella || cost > 0 || resolvingMelody || copy) && <div className="flex items-center justify-center gap-2 border-t border-ctp-teal/30 pt-2">
              <div data-player-stack className="w-12 shrink-0"><Face card={stack} /></div>
              <div>{phase === "casellaReveal" ? "Material deck" : copy ? "Song copy" : "Stack"}<Details card={stack} /></div>
            </div>}
          </section>
          <div className="col-start-3 row-start-1">
            <div data-player-banished className="relative mx-auto mb-1 aspect-[7/5] w-full max-w-20 rounded-md border border-dashed border-ctp-overlay0 bg-ctp-base/40">
              {banished && <div className="absolute left-1/2 top-1/2 w-[71.43%] -translate-x-1/2 -translate-y-1/2 rotate-90"><Face card={cards[banished]} /></div>}
            </div>
            Banishment
            {banished && <Details card={cards[banished]} />}
          </div>
          <div className="col-start-3 row-start-2">
            <div data-player-deck ref={deck} className="mx-auto mb-2 w-12 shadow-[2px_3px_0_#445273,4px_6px_0_#19243b] sm:w-14">
              <Back label="Face-down main deck" />
            </div>
            Main deck
          </div>
          <div className="col-start-3 row-start-3">
            <div className="mx-auto mb-1 aspect-[5/7] w-12 rounded-md border border-dashed border-ctp-overlay0 bg-ctp-base/40 sm:w-14">
              {song.faceUp && <Face card={examples.action} />}
            </div>
            Graveyard
            {song.faceUp && <Details card={examples.action} />}
          </div>
        </div>
        <div className="mt-2 flex min-h-24 items-center gap-3 rounded-xl border border-dashed border-ctp-teal/50 bg-ctp-base/50 p-2">
          <h3 className="text-sm font-semibold">Memory · {memory.length}</h3>
          <div className="flex flex-1 gap-2">
            {memory.map((id, index) => <div data-memory key={id} className="w-full max-w-14">
              <Back label={`Face-down memory card ${index + 1}`} />
            </div>)}
          </div>
        </div>
      </div>
      {guideByHand && instructions}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Your hand · {hand.length}</h3>
        <div className="flex flex-wrap gap-2">
          {phase === "casellaAria" && <Button variant="primary" onClick={advance}>Recollect 2 cards</Button>}
          {phase === "casellaRecollected" && <Button variant="primary" onClick={advance}>Draw for turn</Button>}
          {cost > 0 && <Button onClick={() => dispatch({ type: "undo" })}>{memory.length ? "Undo" : "Cancel"}</Button>}
          {cost > 0 && <Button variant="primary" disabled={!paid} onClick={advance}>Pay {cost} reserve</Button>}
          {phase === "resolve" && <Button variant="primary" onClick={() => {
            origin.current = deck.current?.getBoundingClientRect() ?? null;
            advance();
          }}>Draw into memory</Button>}
          {phase === "recollect" && <Button variant="primary" onClick={advance}>Recollect 3 cards</Button>}
          {phase === "done" && <Button variant="primary" onClick={() => dispatch({ type: "restart" })}>Play again</Button>}
        </div>
      </div>
      <div ref={handRow} className="flex flex-wrap justify-center gap-2">
        {hand.map(id => {
          const card = cards[id];
          const selectable = phase === "ally" ? id === "fan" : phase === "play" ? id === "melody" : cost > 0 && !paid;
          const verb = cost ? "Reserve" : "Play";
          return <div key={id} data-hand-card={id} className="w-[calc(25%-6px)] max-w-28">
            {selectable ? <Button size="sm" aria-label={`${verb} ${card.name}`} onClick={event => select(id, event.currentTarget)}
              className="block w-full border-ctp-blue bg-ctp-blue/10 !p-0 text-ctp-blue">
              <Face card={card} /><span className="block py-1">{verb}</span>
            </Button> : <Face card={card} />}
            <Details card={card} />
          </div>;
        })}
      </div>
    </div>
  </div>;
}
