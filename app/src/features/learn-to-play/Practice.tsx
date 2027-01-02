import { challengeGoal, challengeHint } from "./challenge";
import { isFinish, plans } from "./finish";
import RuleText from "./RuleText";
import { Portrait } from "../../components/ChampionMessage";
import { practiceLine } from "./practiceDialogue";
import { type ReactNode, useLayoutEffect, useReducer, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Face, MentionedCards } from "./TutorialCards";
import { mentionedCards, aggression, wind, water, retainer, beatrice, droid, chromatic } from "./cardMentions";
import Button from "../../components/ui/Button";
import { examples } from "./cards";
import { finalState, beatriceMemory, cards, combatBoard, type AttackTarget, isSecondTurn, isThirdTurn, paidCount, suggestedReserves, selectableCard, opponentBoard, play, reserveCost, songBoard, start, type CardId, type Turn } from "./practiceTurn";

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

function CounterDie({ value }: { value: 1 | 2 | 3 }) {
  return <span className="absolute left-1/2 top-1/2 size-8 -translate-x-1/2 -translate-y-1/2">
    <Die value={value} tone={value === 2 ? "violet" : "green"} />
  </span>;
}

function SongDeck({ choose, challenge }: { choose: (correct: boolean) => void; challenge: boolean }) {
  return <section aria-label="Song deck" className="rounded-xl border border-ctp-mauve/40 bg-ctp-mauve/10 p-2">
    <h3 className="mb-2 text-sm font-semibold">Song deck · 4 face down</h3>
    <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-4">
      {songs.map(song => <div key={song.slug} className="mx-auto w-full max-w-32 text-center">
        {challenge || song === chromatic ? <Button variant={challenge ? "secondary" : "primary"} onClick={() => choose(song === chromatic)} aria-label={`Choose ${song.name}`} className="block w-full !p-1">
          <Face card={song} /><span className="block py-1">Choose · {song.cost} aria</span>
        </Button> : <><Face card={song} /><p className="mt-1 text-sm">{song.cost} aria</p></>}
        <Details card={song} />
      </div>)}
    </div>
  </section>;
}

function Back({ label }: { label: string }) {
  return <div role="img" aria-label={label} className="relative grid aspect-[5/7] w-full place-items-center overflow-hidden rounded-[5%] bg-slate-950 bg-[radial-gradient(ellipse,#365388,#101932)] shadow-md ring-1 ring-inset ring-amber-200/70">
    <span aria-hidden="true" className="grid aspect-square w-1/2 rotate-45 place-items-center border border-amber-200/80 text-amber-100">✧</span>
    <img src="/images/grand-archive-back.webp" alt="" draggable={false}
      className="absolute inset-0 size-full object-cover" onError={event => { event.currentTarget.hidden = true; }} />
  </div>;
}

function Details({ card }: { card: { name: string; slug: string } }) {
  return <Link to={`/cards/${card.slug}`} className="flex min-h-control items-center justify-center rounded text-center text-xs font-semibold text-ctp-blue hover:underline focus-visible:outline-2 [overflow-wrap:anywhere]">{card.name}</Link>;
}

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

function Opening({ phase, hand, children, challenge }: {
  challenge: boolean;
  phase: keyof typeof setupActions;
  hand: CardId[];
  children: ReactNode;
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

  return <div ref={board} className="space-y-3 rounded-2xl border border-ctp-surface1 bg-[radial-gradient(ellipse_at_top,var(--color-ctp-surface1),var(--color-ctp-mantle))] p-2 sm:p-5">
    <div className="grid grid-cols-2 gap-3 pb-9 text-center text-sm font-semibold">
      {([["You · Casella", wind, 3], ["Beatrice", water, 5]] as const).map(([player, spirit, roll]) =>
        <div key={player} className="flex flex-col items-center gap-2 rounded-xl bg-ctp-base/70 p-2 pb-10 -mb-9 ring-1 ring-ctp-teal/40">
          <p>{player}</p>
          {revealed ? <div className={dealt ? "flex w-full items-center gap-2" : "w-28"}>
            <div className={dealt ? "w-11 shrink-0" : undefined}><Face card={spirit} /></div>
            <Details card={spirit} />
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
      <div data-opening-hand className="pb-9 grid grid-cols-4 gap-1 sm:grid-cols-7 sm:gap-2">
        {hand.map(id => <div key={id} className={!challenge && (id === "fan" || id === "openingHarmony") ? "rounded-lg ring-2 ring-ctp-yellow" : ""}><Face card={cards[id]} /><Details card={cards[id]} /></div>)}
      </div>
    </>}
    {children}
  </div>;
}

function Opponent({ phase, opponentBanishment, target, opening }: Pick<Turn, "phase" | "opponentBanishment" | "target" | "opening">) {
  const banished = opponentBanishment === undefined ? undefined : beatriceMemory[opponentBanishment];
  const pendingChampion = phase === "reveal" || phase === "paid";
  const board = opponentBoard(phase, target, opening);
  const expanded = isSecondTurn(phase) || phase === "firstTurn" || board.onStack || phase === "entered";
  const final = isFinish(phase) ? finalState({ phase, target, opening }) : undefined;
  const armaton = beatriceMemory[2];
  const announced = final ? (final.hasAlly ? aggression : armaton) : pendingChampion ? beatrice : isThirdTurn(phase) ? droid : retainer;
  const field = [board.leveled ? beatrice : water];
  if (board.retainer) field.push(retainer);
  if (board.droid) field.push(droid);
  if (final?.hasAlly && !board.retainer) field.push(armaton);
  if (final?.linked) field.push(aggression);
  const combat = combatBoard(phase, target, opening);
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
          {combat.droidDefeated && <>
            <div className="mx-auto w-12"><Face card={droid} /></div>
            <Details card={droid} />
          </>}
          {combat.defeated && <>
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
            <div data-entered={card === (final ? final.linked ? aggression : armaton : isThirdTurn(phase) ? droid : retainer) || undefined} data-leveled={card === beatrice || undefined} className="relative mx-auto max-w-14">
              {card === beatrice && <div aria-hidden="true" className="absolute -left-1 -top-1 w-full"><Face card={water} /></div>}
              <div className={((card === retainer || card === armaton) && (isThirdTurn(phase) || final?.botRested)) || (card === droid && phase === "trade") ? "rotate-90 scale-[0.7]" : ""}><Face card={card} /></div>
            </div>
            <Details card={card} />
            {final && (card === retainer || card === armaton) && <p>{final.linked ? final.botHit ? 3 : 5 : 2} power · {final.botRested ? "Rested" : "Awake"}</p>}
            {card === aggression && <p>Linked</p>}
          </div>)}
        </div>
        <p>{board.damage} damage · {board.leveled ? 19 : 15} life</p>
      </div>
      <div><div className="mx-auto mb-1 w-8"><Back label="Beatrice’s material deck" /></div>Material deck</div>
    </div>
    {(board.onStack || pendingChampion) && <div className="mt-2 flex items-center justify-center gap-3 rounded-lg border border-ctp-mauve/50 bg-ctp-base/60 p-2">
      <div data-announced className="w-16"><Face card={announced} /></div>
      <div><p className="text-ctp-mauve">{phase === "reveal" ? "Material deck" : "Stack"}</p><Details card={announced} /></div>
    </div>}
  </section>;
}

function Combat({ phase, target: laterTarget, opening, choose }: Pick<Turn, "phase" | "target" | "opening"> & { choose: (target: AttackTarget) => void }) {
  const combat = combatBoard(phase, laterTarget, opening);
  const target = combat.early ? opening?.target : laterTarget;
  const power = combat.early ? combat.earlyPower : 5;
  const rested = "rotate-90 scale-[0.7] motion-safe:transition-transform";
  return <section aria-label="Combat" className="rounded-xl border border-ctp-teal/40 bg-ctp-mantle p-3 text-center text-sm">
    <div className="flex items-start justify-evenly gap-2">
      <div className="min-w-0 flex-1">
        <p className="mb-2 font-semibold text-ctp-teal">Attacker</p>
        <div className="relative mx-auto max-w-20 sm:max-w-28">
          <div className={combat.fanRested ? rested : ""}><Face card={examples.ally} /></div>
          {!combat.early && <CounterDie value={1} />}
        </div>
        <Details card={examples.ally} />
        <p>{power} power</p>
        <p>{combat.fanRested ? "Rested" : "Awake"}</p>
        {phase === "openingDamage" && <p>{combat.fanDamage} damage</p>}
      </div>
      {(["beatrice", "retainer"] as const).map(id => {
        if ((target && target !== id) || (!combat.early && combat.cleared && id === "retainer")) return null;
        const ally = id === "retainer";
        const card = ally ? retainer : combat.early ? water : beatrice;
        const label = ally ? "DisCorp Retainer" : combat.early ? "Spirit of Water" : "Beatrice";
        return <div key={id} className="min-w-0 flex-1">
          <p className="mb-2 font-semibold text-ctp-mauve">{ally && combat.defeated ? "Graveyard" : ally ? "Ally" : "Champion"}</p>
          <div className="mx-auto max-w-20 sm:max-w-28">
            <div className={combat.incoming && !combat.defeated ? rested : ""}><Face card={card} /></div>
          </div>
          <Details card={card} />
          <p>{ally ? "2 power · 3 life" : combat.early ? "15 life" : "19 life"}</p>
          {!target ? <Button className="mt-2 w-full ring-2 ring-ctp-yellow" size="sm" aria-label={`Attack ${label}`} onClick={() => choose(id)}>Attack {label}</Button>
            : <p>{ally && combat.defeated ? "Defeated" : phase === "openingDamage" && ally ? "2 damage · Rested" : combat.incoming ? "Rested" : ally ? "Awake" : `${combat.championDamage} damage`}</p>}
        </div>;
      })}
    </div>
    <div className="mt-3 rounded-lg bg-ctp-base p-2">
      {combat.early && <p>{combat.incoming ? `${power} damage to Retainer · 2 back to Gusty Fan` : opening?.boosted ? "2 base + 2 Harmony + 2 Breezy Consonance" : "Turn 2 · No damage prevention yet"}</p>}
      {!combat.early && combat.incoming > 0 && <p className="font-semibold">{phase === "end"
        ? `2 incoming − ${combat.prevented} prevented = ${combat.fanDamage} damage to Gusty Fan`
        : "5 damage to Retainer · 2 back to Gusty Fan"}</p>}
      {!combat.early && <p>Chromatic · {combat.protection} prevention left</p>}
    </div>
  </section>;
}

function ThirdCombat({ phase, target, opening }: Pick<Turn, "phase" | "target" | "opening">) {
  const combat = combatBoard(phase, target, opening);
  const againstDroid = phase === "trade" || phase === "fastResolve";
  const defender = combat.counter ? examples.champion : againstDroid ? droid : beatrice;
  const attacker = combat.counter ? retainer : examples.ally;
  const power = combat.counter ? 2 : songBoard(phase).power;
  const damage = combat.counter ? combat.casellaDamage : combat.championDamage;
  return <section aria-label="Third turn combat" className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-ctp-teal/40 bg-ctp-mantle p-3 text-center text-sm">
    <div className="min-w-0">
      <div className="mx-auto max-w-20">
        <div className={combat.counter || combat.fanRested ? "rotate-90 scale-[0.7]" : ""}><Face card={attacker} /></div>
      </div>
      <Details card={attacker} />
      <p>{power} power</p>
      {!combat.counter && <p>{combat.fanDamage} damage · 4 life</p>}
    </div>
    <span className="font-bold text-ctp-teal">{phase === "done" ? "7 dealt" : phase === "awake" || phase === "thirdDraw" ? "Ready" : "Attack →"}</span>
    <div className="min-w-0">
      <div className="mx-auto max-w-20">
        <div className={phase === "trade" ? "rotate-90 scale-[0.7]" : ""}><Face card={defender} /></div>
      </div>
      <Details card={defender} />
      <p>{againstDroid ? "1 power · 2 life" : damage + " damage · 19 life"}</p>
    </div>
  </section>;
}

function FinalCombat({ board, casellaDamage, victory }: {
  board: ReturnType<typeof finalState>;
  casellaDamage: number;
  victory: boolean;
}) {
  const attacker = board.botTurn ? (board.retainer ? retainer : beatriceMemory[2]) : examples.ally;
  const defender = board.botTurn ? examples.champion : beatrice;
  const rested = board.botTurn ? board.botRested : board.fanRested;
  const power = board.botTurn ? 5 : board.fanPower;
  const damage = board.botTurn ? casellaDamage : board.damage;
  const hit = victory ? board.finalPower : board.botTurn && board.botHit ? 5 : 0;
  return <section aria-label="Final combat" className={`grid grid-cols-2 gap-3 rounded-xl border p-3 text-center text-sm ${victory ? "border-ctp-yellow bg-ctp-yellow/10" : "border-ctp-teal/50 bg-ctp-mantle"}`}>
    <div>
      <div className="relative mx-auto w-20">
        <div className={rested ? "rotate-90 scale-[0.7]" : ""}><Face card={attacker} /></div>
        {!board.botTurn && <CounterDie value={1} />}
      </div>
      <Details card={attacker} />
      <p>{hit ? `${hit} dealt` : `${power} power`} · {rested ? "Rested" : "Awake"}</p>
    </div>
    <div>
      <div className="mx-auto w-20"><Face card={defender} /></div>
      <Details card={defender} />
      <p>{damage} damage · 19 life</p>
      <p className="font-bold text-ctp-peach">{victory ? "Defeated" : board.botTurn ? `${19 - damage} life left` : `${19 - damage} to lethal`}</p>
    </div>
  </section>;
}

function AskCasella({ hint, title, onAsk }: { hint: string; title: string; onAsk: () => void }) {
  const [open, setOpen] = useState(false);
  const references = mentionedCards(title + " " + hint);
  return <>
    <Button size="sm" aria-expanded={open} onClick={() => { if (!open) onAsk(); setOpen(!open); }}
      className="inline-flex shrink-0 items-center gap-2 !border-amber-200/50 !px-2 !text-amber-200 hover:!bg-white/10">
      {open ? "Hide hint" : "Ask Casella"}
    </Button>
    {open && <div className="w-full border-t border-white/20 pt-2">
      <div className="flex gap-3">
        <Portrait speaker="Casella" src={`/images/spoilers/${examples.champion.slug}.webp`} />
        <div><p className="text-xs font-bold uppercase tracking-widest text-amber-200">Casella</p>
          <p className="text-sm leading-relaxed"><RuleText cards={references}>{hint}</RuleText></p>
        </div>
      </div>
      <MentionedCards cards={references} />
    </div>}
  </>;
}

export default function Practice({ challenge = false }: { challenge?: boolean }) {
  const [miss, setMiss] = useState("");
  const [{ phase, hand, memory, banished, opponentBanishment, aria, target, opening, attempt }, dispatch] = useReducer(play, start);
  const opponent = useRef<HTMLDivElement>(null);
  const mat = useRef<HTMLDivElement>(null);
  const handRow = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef<DOMRect | null>(null);
  const cardMoves = useRef<{ from: DOMRect; target: string }[]>([]);
  const lastPhase = useRef(phase);
  const combat = combatBoard(phase, target, opening);
  const [title, speaker, hint, finishAction] = practiceLine(phase, target, opening, hand.includes("openingHarmony"));
  const portrait = speaker === "Beatrice" ? beatrice : examples.champion;
  const song = songBoard(phase);
  const copy = phase === "chromatic" || phase === "premiere" || phase === "protect";
  const resolvingMelody = phase === "resolve" || phase === "sing" || phase === "songs";
  const cost = reserveCost(phase);
  const final = isFinish(phase) ? finalState({ phase, target, opening }) : undefined;
  const showBotMat = final?.botTurn && !final.linked;
  const count = paidCount(phase, memory, attempt);
  const paid = count === cost;
  const suggested = suggestedReserves(phase, hand, count);
  const scene = combat.counter || ["thirdDraw", "intercept", "fastResolve", "trade", "awake", "secondAttack", "done"].includes(phase);
  const earlyGrave = opening?.boosted && !song.faceUp;
  const harmonyPlayed = !!final || ["awake", "secondAttack", "done"].includes(phase);
  const topGrave = final?.melodyUsed && !final.harmonyUsed ? cards.encoreDraw : earlyGrave || harmonyPlayed ? cards.harmony : examples.action;
  const pendingCasella = phase === "casellaReveal" || phase === "casellaPaid";
  const champion = banished && !pendingCasella ? examples.champion : wind;
  const allyInPlay = pendingCasella || isSecondTurn(phase) || !!banished || combat.early || phase === "boostPay" || phase === "level";
  const stack = phase === "payMelody" ? cards.encoreDraw : phase === "payHarmony" || phase === "harmonyPay" || phase === "boostPay" ? cards.harmony : copy ? chromatic : pendingCasella ? examples.champion : phase === "allyPay" ? examples.ally : examples.action;
  const earlyActions: Partial<Record<Turn["phase"], string>> = {
    done: "End turn",
    defenderDraw: "Play Hiemal Disruption Droid", droidReveal: "Reserve first card", droidOne: "Reserve second card",
    droidPaid: "Resolve Hiemal Disruption Droid",
    counterattack: "Resolve Retainer’s attack", counterHit: "Play Hiemal Disruption Droid",
    thirdDraw: "Attack Beatrice", intercept: "Resolve Intercept", fastResolve: "Draw into memory",
    trade: "Resolve combat damage", awake: "Attack Beatrice again", secondAttack: "Deal 7 damage",
    firstTurn: "Reveal DisCorp Retainer", announce: "Reserve first card",
    reserveOne: "Reserve second card", reserveTwo: "Reserve third card",
    reserveThree: "Resolve DisCorp Retainer", entered: "Draw 1 card",
    wake: "Reveal Beatrice", reveal: "Banish 1 at random", paid: "Level up Beatrice",
    leveled: "Recollect 2 cards", recollected: "Draw for turn", drawn: "Start my second turn",
    sing: "Open Song deck", premiere: "Give Gusty Fan 1 buff counter", protect: "Resolve Chromatic",
    openingDamage: "Pass to Beatrice", openingDeclared: "Check retaliation", openingDefense: "Resolve damage", level: "Reveal Casella", casellaReveal: "Banish 1 at random",
    casellaPaid: "Level up Casella", casellaEntered: "Place 2 aria counters",
  };
  const earlyAction = finishAction ?? earlyActions[phase];
  const guideByHand = phase === "lastMelody" || phase === "lastHarmony" || phase === "casellaRecollected" || phase === "play" || phase === "ally" || phase === "returned" || phase === "response" || phase === "harmony" || cost > 0;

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
      const target = showBotMat || isSecondTurn(phase) || opponentBoard(phase).onStack || ["firstTurn", "entered", "attack", "declared", "retaliation", "end", "opponent", "defenderDraw"].includes(phase) ? opponent.current : mat.current;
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
  }, [phase, memory, guideByHand, showBotMat]);

  function select(id: CardId, button: HTMLButtonElement) {
    // Copies have distinct IDs in the scripted deck, but either copy plays identically.
    if (id === "openingHarmony" && phase === "harmony") id = "harmony";
    if (id === "openingHarmony" && phase === "lastHarmony") id = "lastBreeze";
    if (!selectableCard(phase, id, count)) {
      setMiss(`${cards[id].name} doesn’t fit this play. Try another card.`);
      return;
    }
    setMiss("");
    if (cost) origin.current = button.getBoundingClientRect();
    dispatch({ type: "select", id });
  }

  function track(source: string, target: string) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const from = opponent.current?.querySelector(source)?.getBoundingClientRect();
    if (from) cardMoves.current.push({ from, target });
  }

  function advance() {
    setMiss("");
    if (phase === "botWake") {
      track('[data-zone="Memory"] > :first-child', '[data-zone="Hand"] > :nth-last-child(2)');
      track('[data-zone="Memory"] > :last-child', '[data-zone="Hand"] > :last-child');
    }
    if (phase === "botRecollect") track("[data-main]", '[data-zone="Hand"] > :last-child');
    if (phase === "lastRecollect") track("[data-player-deck]", '[data-hand-card="lastBreeze"]');
    if (phase === "returned") track("[data-player-deck]", '[data-hand-card="harmony"]');
    if (phase === "fastResolve") track("[data-player-deck]", "[data-memory]:last-child");
    if (phase === "level") track("[data-player-material]", "[data-player-stack]");
    if (phase === "casellaReveal") {
      const index = Math.floor(Math.random() * memory.length);
      track(`[data-memory]:nth-child(${index + 1})`, "[data-player-banished]");
      dispatch({ type: "level", index });
      return;
    }
    if (phase === "casellaPaid") track("[data-player-stack]", "[data-player-champion]");
    if (phase === "casellaAria" || phase === "recollect" || phase === "lastWake") {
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
    const announcing = phase === "botDraw" || phase === "firstTurn" || phase === "counterHit" || phase === "defenderDraw";
    if (announcing || opponentBoard(phase).onStack) {
      const resolving = phase === "armatonTwo" || phase === "linkPaid" || phase === "reserveThree" || phase === "droidPaid";
      const source = resolving ? "[data-announced]" : '[data-zone="Hand"] > :last-child';
      const target = resolving ? "[data-entered]" : announcing ? "[data-announced]" : '[data-zone="Memory"] > :last-child';
      track(source, target);
    }
    dispatch({ type: "advance" });
  }
  const setup = phase === "roll" || phase === "order" || phase === "spirits" || phase === "dealt";
  const action = setup ? setupActions[phase] : earlyAction;
  const message = cost > 0 && paid ? "That covers our cost. Confirm payment, or undo your last pick." : hint;
  const references = mentionedCards(title + " " + message);
  const solo = challenge && phase !== "victory";
  const help = cost > 0 && (paid || (phase === "allyPay" && !hand.includes("openingHarmony")))
    ? message : challengeHint(phase, speaker, message, suggested, final?.plan);
  const prompt = challengeGoal(phase, title, cost);
  const picking = ["ally", "play", "response", "harmony", "lastMelody", "lastHarmony"].includes(phase);
  const instructions = <div data-component={solo ? "Challenge" : "ChampionMessage"}
    className="relative z-10 mx-auto w-[96%] max-w-2xl rounded-xl border border-amber-200/50 bg-slate-950/90 px-3 py-3 text-slate-50 shadow-[0_12px_32px_#0008] backdrop-blur-md [&_[aria-haspopup=dialog]]:text-sky-200 sm:px-6">
    {solo ? <div className="flex flex-wrap items-center justify-between gap-2">
      <div aria-live="polite" className="min-w-0 flex-1">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-200">Challenge</p>
        <h2 ref={heading} tabIndex={-1} className="text-sm font-bold sm:text-lg">{prompt}{cost > 0 && ` · ${count}/${cost}`}</h2>
      </div>
      <AskCasella title={title} key={`${phase}-${count}-${attempt}`} hint={help} onAsk={() => setMiss("")} />
      {miss && <p role="status" className="w-full text-sm text-amber-200">{miss}</p>}
    </div> : <>
    <div aria-live="polite" aria-atomic="true">
      <div className="flex items-center gap-3">
        <div className="rounded-full ring-2 ring-amber-200 ring-offset-2 ring-offset-slate-950">
          <Portrait key={speaker} speaker={speaker} src={`/images/spoilers/${portrait.slug}.webp`} />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-200">{speaker}</p>
          <h2 ref={heading} tabIndex={-1} className="text-base font-bold sm:text-lg"><RuleText cards={references}>{title}</RuleText>{cost > 0 && ` · ${count}/${cost}`}</h2>
        </div>
      </div>
      <p className="mt-2 text-sm leading-relaxed sm:text-base"><RuleText cards={references}>{message}</RuleText></p>
    </div>
    <MentionedCards cards={references} />
    </>}
    {phase === "findLethal" && final && <div className="mt-3 space-y-2">
      <div role="group" aria-label="Choose a winning play" className="grid grid-cols-2 gap-2">
        {plans.map(plan => <Button key={plan.damage} size="sm" aria-pressed={attempt === plan.damage}
          className="!text-white aria-pressed:border-amber-200 hover:!bg-white/10"
          onClick={() => dispatch({ type: "plan", damage: plan.damage })}>
          {plan.name}<span className="block text-amber-200">{plan.cost} reserve</span>
        </Button>)}
      </div>
      {attempt && <p role="status" className="text-sm text-amber-200">{solo ? "Try another play." : attempt < final.needed
        ? `That deals ${attempt}. We’d still need ${final.needed - attempt} more damage. Try again.`
        : `That wins for ${attempt} damage, but we can spend less reserve. Try again.`}</p>}
    </div>}
    <div className="mt-2 flex flex-wrap justify-end gap-2 empty:hidden [&_button]:bg-amber-200 [&_button]:text-slate-950">
      {phase === "pass" && hand.includes("openingHarmony") && <Button variant="primary" onClick={() => dispatch({ type: "select", id: "openingHarmony" })}>Play Breezy Consonance</Button>}
      {(phase === "pass" || phase === "boosted") && <Button className="!bg-transparent !text-white" onClick={advance}>Pass to Beatrice</Button>}
      {action && <Button variant="primary" onClick={advance}>{action}</Button>}
      {phase === "declared" && <Button variant="primary" onClick={advance}>Check retaliation</Button>}
      {phase === "retaliation" && <Button variant="primary" onClick={advance}>Resolve damage</Button>}
      {phase === "end" && <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={advance}>End turn</Button>
        <Button onClick={() => dispatch({ type: "retryCombat" })}>Replay combat</Button>
      </div>}
      {phase === "victory" && <Button variant="primary" onClick={() => dispatch({ type: "restart" })}>Play again</Button>}
      {phase === "opponent" && <Button variant="primary" onClick={advance}>Start my turn</Button>}
    </div>
  </div>;

  if (setup) {
    return <div ref={mat} className="scroll-mt-20 space-y-3">
      <Opening phase={phase} hand={hand} challenge={challenge}><div className="-mt-10">{instructions}</div></Opening>
    </div>;
  }

  return <div ref={opponent} className="scroll-mt-20 space-y-2">
    {!combat.active && <Opponent phase={phase} opponentBanishment={opponentBanishment} target={target} opening={opening} />}
    <div ref={mat} className="scroll-mt-20 space-y-3">
      {final && !showBotMat && !guideByHand && <FinalCombat board={final} casellaDamage={combat.casellaDamage} victory={phase === "victory"} />}
      {scene && <ThirdCombat phase={phase} target={target} opening={opening} />}
      {!guideByHand && !combat.active && <div className="relative -mb-9">{instructions}</div>}
      {phase === "songs" && <div className="pt-10"><SongDeck challenge={challenge} choose={correct => {
        if (!correct) { setMiss("That Song doesn’t prevent damage. Try again."); return; }
        setMiss("");
        dispatch({ type: "chooseChromatic" });
      }} /></div>}
      {phase === "chromatic" && <div className="pt-10 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => dispatch({ type: "payAria" })}>Remove 2 aria counters</Button>
        <Button onClick={() => dispatch({ type: "undo" })}>Back to Songs</Button>
      </div>}
      {combat.active && <Combat phase={phase} target={target} opening={opening} choose={id => dispatch({ type: "attack", target: id })} />}
      {combat.active && <div className="-mb-9">{instructions}</div>}
      <div className="rounded-2xl border border-ctp-teal/40 bg-gradient-to-br from-ctp-teal/15 via-ctp-mantle to-ctp-blue/10 p-2 pt-10 sm:px-4">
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
                  {aria !== 0 && <CounterDie value={aria} />}
                </div>
                <Details card={champion} />
                {combat.casellaDamage > 0 && <p>{combat.casellaDamage} damage · 19 life</p>}
                {champion !== wind && <p>{aria} aria counters</p>}
              </div>
              {allyInPlay && <div className="min-w-0 max-w-24 flex-1">
                <div className="relative">
                  <div className={combat.fanRested ? "rotate-90 scale-[0.7] motion-safe:transition-transform" : ""}><Face card={examples.ally} /></div>
                  {song.buff && <CounterDie value={1} />}
                </div>
                <Details card={examples.ally} />
                <p>{phase === "openingDamage" ? opening?.boosted ? 4 : 2 : combat.early ? combat.earlyPower : final?.fanPower ?? song.power} power</p>
                {song.buff && <p>1 buff counter</p>}
                {combat.fanDamage > 0 && <p>{combat.fanDamage} damage · {song.buff ? 4 : 3} life</p>}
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
              {(song.faceUp || earlyGrave) && <Face card={topGrave} />}
            </div>
            Graveyard
            {(song.faceUp || earlyGrave) && <Details card={topGrave} />}
            {harmonyPlayed && <p>{(opening?.boosted ? 4 : 3) + Number(!!final?.melodyUsed) + Number(!!final?.harmonyUsed)} cards</p>}
          </div>
        </div>
        <div className="mt-2 mb-6 flex min-h-24 items-center gap-3 rounded-xl border border-dashed border-ctp-teal/50 bg-ctp-base/50 p-2">
          <h3 className="text-sm font-semibold">Memory · {memory.length}</h3>
          <div className="flex flex-1 gap-2">
            {memory.map((id, index) => <div data-memory key={id} className="w-full max-w-14">
              <Back label={`Face-down memory card ${index + 1}`} />
            </div>)}
          </div>
        </div>
      </div>
      {guideByHand && <div className="-mt-6">{instructions}</div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Your hand · {hand.length}</h3>
        <div className="flex flex-wrap gap-2">
          {phase === "casellaAria" && <Button variant="primary" onClick={advance}>Recollect {memory.length} cards</Button>}
          {phase === "casellaRecollected" && <Button variant="primary" onClick={advance}>Draw for turn</Button>}
          {cost > 0 && <Button onClick={() => dispatch({ type: "undo" })}>{count ? "Undo" : "Cancel"}</Button>}
          {cost > 0 && <Button variant="primary" disabled={!paid} onClick={advance}>Pay {cost} reserve</Button>}
          {phase === "resolve" && <Button variant="primary" onClick={() => {
            origin.current = deck.current?.getBoundingClientRect() ?? null;
            advance();
          }}>Draw into memory</Button>}
          {phase === "recollect" && <Button variant="primary" onClick={advance}>Recollect 3 cards</Button>}
          {phase === "returned" && <Button variant="primary" onClick={advance}>Draw for turn</Button>}
        </div>
      </div>
      <div ref={handRow} className="flex flex-wrap justify-center gap-2">
        {hand.map(id => {
          const card = cards[id];
          const selectable = (challenge && picking) || (phase !== "pass" && selectableCard(phase, id, count));
          const verb = cost ? "Reserve" : "Play";
          return <div key={id} data-hand-card={id} className="w-[calc(25%-6px)] max-w-28">
            {selectable ? <Button size="sm" aria-label={`${verb} ${card.name}`} onClick={event => select(id, event.currentTarget)}
              className={`block w-full !p-0 text-ctp-blue ${challenge ? "" : "ring-2 ring-ctp-yellow border-ctp-blue bg-ctp-blue/10"}`}>
              <Face card={card} /><span className="block py-1">{verb}</span>
              {!challenge && suggested.includes(id) && <span className="block bg-ctp-yellow py-1 text-[10px] text-ctp-base">Suggested</span>}
            </Button> : <Face card={card} />}
            <Details card={card} />
          </div>;
        })}
      </div>
    </div>
  </div>;
}
