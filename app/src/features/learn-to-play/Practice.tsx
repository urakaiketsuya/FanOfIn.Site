import { useLayoutEffect, useReducer, useRef } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { examples } from "./cards";
import { cards, opponentBoard, play, start, type CardId, type Turn } from "./practiceTurn";

const guide = {
  play: ["Play Opening Refrain", "It’s your main phase. Choose the Melody in your hand."],
  reserve: ["Pay 2 reserve", "Choose two cards from your hand to place face down in memory."],
  resolve: ["Resolve Opening Refrain", "The Melody gives Gusty Fan +2 power. Draw directly into memory and skip the optional Song."],
  attack: ["Attack with Gusty Fan", "Your ally has been here since last turn. Rest it to attack Beatrice."],
  end: ["4 damage dealt", "Beatrice takes 4 damage. Gusty Fan’s bonus ends this turn."],
  opponent: ["Beatrice plays Simple Bot", "Beatrice skips materialization and draws to six. She reserves two for Simple Bot. With five cards in hand and memory combined, she draws one more into memory."],
  recollect: ["Recollection", "Beatrice ends her turn. Gusty Fan woke up and you skipped materialization. Return all three cards to your hand."],
  done: ["Memory returned", "You got both payment cards back, plus another Gusty Fan from Opening Refrain. Your draw phase is next."],
};

function Face({ card }: { card: { name: string; slug: string } }) {
  return <div className="pointer-events-none">
    <CardArtTile card={undefined} name={card.name} imagePath={`/images/spoilers/${card.slug}.webp`} loading="eager" />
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

const beatrice = { name: "Beatrice, Program Architect", slug: "beatrice-program-architect" };
const bot = { name: "Simple Bot", slug: "simple-bot" };

function HiddenCards({ count, zone }: { count: number; zone: string }) {
  return <div className="flex items-center gap-2">
    {zone} · {count}
    <div className="flex -space-x-2">
      {Array.from({ length: count }, (_, i) => <div className="w-5" key={i}>
        <Back label={`Beatrice’s ${zone} card ${i + 1}`} />
      </div>)}
    </div>
  </div>;
}

function Opponent({ phase }: { phase: Turn["phase"] }) {
  const board = opponentBoard(phase);
  return <section aria-label="Opponent’s playmat" className="rounded-xl border border-ctp-mauve/40 bg-ctp-mauve/10 p-2 text-center text-xs font-semibold">
    <div className="flex items-center justify-between gap-1">
      <span className="text-ctp-mauve">Beatrice · Re:Collection</span>
      <HiddenCards zone="Hand" count={board.hand} />
    </div>
    <div className="my-1 flex justify-center rounded-md border border-dashed border-ctp-mauve/50 py-1">
      <HiddenCards zone="Memory" count={board.memory} />
    </div>
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-center gap-1 sm:grid-cols-[7rem_minmax(0,1fr)_7rem]">
      <div className="flex flex-col items-center gap-1">
        <div className="rounded border border-dashed border-ctp-overlay0 p-1">Graveyard</div>
        <div className="w-8"><Back label="Beatrice’s main deck" /></div>
        Main deck
        <div className="rounded border border-dashed border-ctp-overlay0 px-0.5 py-1">Banishment</div>
      </div>
      <div>
        <div className="flex justify-center gap-2">
          {(board.bot ? [bot, beatrice] : [beatrice]).map(card => <div key={card.slug} className="min-w-0 max-w-20 flex-1">
            <div className="mx-auto max-w-14"><Face card={card} /></div>
            <Details card={card} />
          </div>)}
        </div>
        <p>{board.damage} damage · 19 life</p>
      </div>
      <div><div className="mx-auto mb-1 w-8"><Back label="Beatrice’s material deck" /></div>Material deck</div>
    </div>
  </section>;
}

export default function Practice() {
  const [{ phase, hand, memory }, dispatch] = useReducer(play, start);
  const opponent = useRef<HTMLDivElement>(null);
  const mat = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef<DOMRect | null>(null);
  const lastPhase = useRef(phase);
  const [title, hint] = guide[phase];
  const resolved = ["attack", "end", "opponent", "recollect", "done"].includes(phase);
  const boosted = ["resolve", "attack", "end"].includes(phase);
  const paid = memory.length === 2;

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
      const target = ["attack", "end", "opponent"].includes(phase) ? opponent.current : mat.current;
      const bounds = target?.getBoundingClientRect();
      if (bounds && (bounds.top < 80 || bounds.bottom > window.innerHeight)) target?.scrollIntoView({ block: "start" });
    }
    lastPhase.current = phase;
  }, [phase, memory]);

  function select(id: CardId, button: HTMLButtonElement) {
    if (phase === "reserve") origin.current = button.getBoundingClientRect();
    dispatch({ type: "select", id });
  }

  const advance = () => dispatch({ type: "advance" });
  return <div ref={opponent} className="scroll-mt-20 space-y-2">
    <Opponent phase={phase} />
    <div ref={mat} className="scroll-mt-20 space-y-3">
      <div aria-live="polite" aria-atomic="true">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{title}{phase === "reserve" && ` · ${memory.length}/2`}</h2>
        <p className="text-sm leading-5 text-ctp-subtext1">{phase === "reserve" && paid ? "Confirm payment or undo your last pick." : hint}</p>
      </div>
      {phase === "attack" && <Button variant="primary" onClick={advance}>Attack with Gusty Fan</Button>}
      {phase === "end" && <Button variant="primary" onClick={advance}>End turn</Button>}
      {phase === "opponent" && <Button variant="primary" onClick={advance}>Start my turn</Button>}
      <div className="rounded-2xl border border-ctp-teal/40 bg-gradient-to-br from-ctp-teal/15 via-ctp-mantle to-ctp-blue/10 p-2 sm:px-4">
        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)_4.5rem] items-start gap-x-1 gap-y-2 text-center text-xs font-semibold sm:grid-cols-[7rem_minmax(0,1fr)_7rem] sm:gap-x-4">
          <div className="col-start-1 row-start-2">
            <div className="mx-auto mb-2 w-12 shadow-[2px_3px_0_#445273,4px_6px_0_#19243b] sm:w-14">
              <Back label="Face-down material deck" />
            </div>
            Material deck
          </div>
          <section aria-label="Field" className="col-start-2 row-span-3 row-start-1 flex h-full min-w-0 flex-col justify-center gap-2 rounded-xl border border-ctp-teal/30 bg-ctp-base/30 px-1 py-2">
            <h3 className="uppercase tracking-widest text-ctp-teal">Field</h3>
            <div className="flex justify-center gap-2 sm:gap-6">
              <div className="min-w-0 max-w-24 flex-1">
                <Face card={examples.champion} /><Details card={examples.champion} />
              </div>
              <div className="min-w-0 max-w-24 flex-1">
                <div className={phase === "end" || phase === "opponent" ? "rotate-90 scale-[0.7] motion-safe:transition-transform" : ""}><Face card={examples.ally} /></div>
                <Details card={examples.ally} />
                <p>{phase === "end" || phase === "opponent" ? "Rested" : boosted ? "4 power" : "2 power"}</p>
              </div>
            </div>
            {(phase === "reserve" || phase === "resolve") && <div className="flex items-center justify-center gap-2 border-t border-ctp-teal/30 pt-2">
              <div className="w-12 shrink-0"><Face card={examples.action} /></div>
              <div>Stack<Details card={examples.action} /></div>
            </div>}
          </section>
          <div className="col-start-3 row-start-1">
            <div className="mx-auto mb-1 aspect-[7/5] w-full max-w-20 rounded-md border border-dashed border-ctp-overlay0 bg-ctp-base/40" />
            Banishment
          </div>
          <div className="col-start-3 row-start-2">
            <div ref={deck} className="mx-auto mb-2 w-12 shadow-[2px_3px_0_#445273,4px_6px_0_#19243b] sm:w-14">
              <Back label="Face-down main deck" />
            </div>
            Main deck
          </div>
          <div className="col-start-3 row-start-3">
            <div className="mx-auto mb-1 aspect-[5/7] w-12 rounded-md border border-dashed border-ctp-overlay0 bg-ctp-base/40 sm:w-14">
              {resolved && <Face card={examples.action} />}
            </div>
            Graveyard
            {resolved && <Details card={examples.action} />}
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Your hand · {hand.length}</h3>
        <div className="flex flex-wrap gap-2">
          {phase === "reserve" && <Button onClick={() => dispatch({ type: "undo" })}>{memory.length ? "Undo" : "Cancel"}</Button>}
          {phase === "reserve" && <Button variant="primary" disabled={!paid} onClick={advance}>Pay 2 reserve</Button>}
          {phase === "resolve" && <Button variant="primary" onClick={() => {
            origin.current = deck.current?.getBoundingClientRect() ?? null;
            advance();
          }}>Draw into memory</Button>}
          {phase === "recollect" && <Button variant="primary" onClick={advance}>Recollect 3 cards</Button>}
          {phase === "done" && <Button variant="primary" onClick={() => dispatch({ type: "restart" })}>Play again</Button>}
        </div>
      </div>
      <div className="flex justify-center gap-2">
        {hand.map(id => {
          const card = cards[id];
          const selectable = phase === "play" ? id === "melody" : phase === "reserve" && !paid;
          const verb = phase === "play" ? "Play" : "Reserve";
          return <div key={id} className="w-[calc(25%-6px)] max-w-28">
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
