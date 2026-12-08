import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CARD_RESULTS_TARGET, CARD_RESULTS_TURNS, computeCardResults, type Card, type DeckFormat, type OmnidexDecklist } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import DialogSheet from "../../components/ui/DialogSheet";

const percent = (probability: number) => new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format(probability);
const blockerLabels = { hand: "Copy unavailable in hand", element: "Element inactive", reserve: "Insufficient reserve at an eligible window" };

export function DeckResultsPicker({ decklist, cardsByName, open }: {
  decklist: OmnidexDecklist; cardsByName: Map<string, Card>; open: (name: string) => void;
}) {
  const names = [...new Set(decklist.main.filter(line => line.quantity > 0).map(line => line.card))];
  if (!names.length) return <p className="py-4 text-sm text-ctp-subtext1">No main-deck cards.</p>;
  names.sort((a, b) => Number(b === CARD_RESULTS_TARGET) - Number(a === CARD_RESULTS_TARGET));
  return <div className="my-3 grid grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-3">
    {names.map(name => <button key={name} type="button" aria-haspopup="dialog" aria-label={name} onClick={() => open(name)} className="self-start rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
      <CardArtTile card={cardsByName.get(name)} name={name} />
      <span className="mt-1 block break-words text-xs">{name}</span>
    </button>)}
  </div>;
}

export function CardResultsModal({ name, decklist, cardsByName, format, turn, selectTurn, close }: {
  name: string; decklist: OmnidexDecklist; cardsByName: Map<string, Card>; format?: DeckFormat;
  turn: number; selectTurn: (turn: number) => void; close: () => void;
}) {
  const card = cardsByName.get(name);
  const sync = useSyncProgress();
  const copies = [...decklist.main, ...decklist.material, ...decklist.sideboard, ...(decklist.song ?? [])].reduce((count, line) => count + (line.card === name ? line.quantity : 0), 0);
  const result = useMemo(() => {
    if (format === "PANTHEON") return null;
    const lines = (section: OmnidexDecklist["main"]) => section.map(line => ({ name: line.card, quantity: line.quantity }));
    return computeCardResults({ main: lines(decklist.main), material: lines(decklist.material) }, cardsByName, name);
  }, [name, decklist, cardsByName, format]);
  const point = result?.points[turn - 1];
  const needsCatalog = name === CARD_RESULTS_TARGET && [...decklist.main, ...decklist.material].some(line => !cardsByName.has(line.card));
  const loading = (needsCatalog || !card) && (sync.phase === "idle" || sync.phase === "syncing");
  const [copyStatus, setCopyStatus] = useState("");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyStatus("Link copied.");
    } catch {
      setCopyStatus("Could not copy the link.");
    }
  }

  return <DialogSheet title="Card Results" onDismiss={close} footer={<div className="flex flex-wrap items-center gap-3">
    <Button onClick={() => void copyLink()}>Copy result link</Button>
    <span role="status" className="text-sm">{copyStatus}</span>
  </div>}>
    <div className="flex items-start gap-4">
      <div className="w-24 shrink-0"><CardArtTile card={card} name={name} /></div>
      <div className="min-w-0 space-y-1">
        <h3 className="break-words text-lg font-semibold">{name}</h3>
        <p className="text-sm text-ctp-subtext1">{copies} {copies === 1 ? "copy" : "copies"} in deck</p>
        {card && <Link to={`/cards/${card.slug}`} className="inline-flex min-h-control items-center text-sm text-ctp-blue hover:underline">View card page</Link>}
      </div>
    </div>
    {result && point ? <div className="mt-4 space-y-5">
      <label className="flex items-center gap-3 text-sm font-semibold">Turn
        <select aria-label="Turn" value={turn} onChange={event => selectTurn(Number(event.target.value))} className="min-h-control rounded-lg border border-ctp-surface1 bg-ctp-mantle px-4">
          {result.points.map(({ turn }) => <option key={turn} value={turn}>{turn}</option>)}
        </select>
      </label>
      <div aria-live="polite" className="grid grid-cols-2 gap-2">
        {[["Drawn", point.drawn], ["Playable", point.playable]].map(([label, chance]) => <div key={label} className="rounded-lg bg-ctp-mantle p-3">
          <div className="text-xs">{label} by turn {turn}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{percent(Number(chance))}</div>
          <progress aria-label={`${label} by turn ${turn}`} value={Number(chance)} max={1} className="h-2 w-full accent-ctp-blue" />
        </div>)}
      </div>
      <section className="space-y-1 text-sm">
        <h3 className="font-semibold">Influence on turn {turn}</h3>
        <p>Reserve cost {result.reserveCost} · No influence required to activate</p>
        {point.influence ? <>
          <p>Median {point.influence.median} · Middle 80% {point.influence.low}–{point.influence.high}</p>
          <p>Jin Bonus threshold of 4 or less met in {percent(point.influence.bonus)} of playable hands.</p>
        </> : <p>No playable windows sampled this turn.</p>}
      </section>
      <section className="space-y-1 text-sm">
        <h3 className="font-semibold">Level-up and element access</h3>
        <p>{percent(point.element)} reached level {result.levelRequired} and enabled {result.element} by turn {turn}.</p>
        <p>{point.levels.map((chance, level) => `Lv. ${level} ${percent(chance)}`).join(" · ")}</p>
        <p>Advanced with Dungeon Guide {percent(point.guide)} · Paid with Floating Memory {percent(point.floating)} · Discarded {percent(point.discard)}</p>
        {result.example && <p className="text-ctp-subtext1">Example · Playable on turn {result.example.turn} after {result.example.guideLevels} Dungeon Guide level-ups, {result.example.floatingMemoryPaid} Floating Memory payments and {result.example.discarded} discards. {result.example.influence} influence and {result.example.reserve} reserve available before activation.{result.example.discardedFloatingUsed.length > 0 && ` Paid memory with discarded ${result.example.discardedFloatingUsed.join(", ")}.`}</p>}
      </section>
      {point.blockers.some(blocker => blocker.chance > 0) && <section className="text-sm">
        <h3 className="font-semibold">Drawn but still unplayable</h3>
        <ul className="mt-1 space-y-1">{point.blockers.filter(blocker => blocker.chance > 0).map(blocker => <li key={blocker.key}>{blockerLabels[blocker.key]} · {percent(blocker.chance)}</li>)}</ul>
      </section>}
      <section className="text-sm">
        <h3 className="font-semibold">First playable turn</h3>
        <ul className="mt-1 space-y-1">{result.points.map(value => <li key={value.turn} className="grid grid-cols-[3.5rem_1fr_3.75rem] items-center gap-2">
          <span>Turn {value.turn}</span><progress aria-label={`First playable on turn ${value.turn}`} value={value.firstPlayable} max={1} className="h-2 w-full accent-ctp-blue" /><span className="text-right tabular-nums">{percent(value.firstPlayable)}</span>
        </li>)}</ul>
        <p>Median first playable turn · {result.points.find(value => value.playable >= .5)?.turn ?? `Beyond turn ${CARD_RESULTS_TURNS}`}</p>
        <p>Unplayable through turn {CARD_RESULTS_TURNS} · {percent(1 - result.points[CARD_RESULTS_TURNS - 1].playable)}</p>
      </section>
      <p className="text-xs text-ctp-subtext1">Jin sequencing estimate · {result.samples} games · Going first · No mulligan or opponent interaction</p>
    </div> : <p role="status" className="mt-4 text-sm text-ctp-subtext1">{loading ? "Loading card details…" : "Calculation unavailable."}</p>}
  </DialogSheet>;
}
