import ChampionMessage from "../../components/ChampionMessage";
import { useId, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CARD_RESULTS_TARGET, CARD_RESULTS_TURNS, computeCardResults, type Card, type OmnidexDecklist } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import DialogSheet from "../../components/ui/DialogSheet";
import { chanceAtLeastOne } from "../../lib/deckChangePreview";
import { inferStartingHandSize, naturalCardsSeenByTurn } from "../../lib/turnToPlay";
import { cardImagePath } from "../../lib/previewCards";

const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 }).format;
const blockerLabels = { hand: "Copy unavailable in a playable zone", element: "Element inactive", reserve: "Insufficient reserve at an eligible window" };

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

type Results = NonNullable<ReturnType<typeof computeCardResults>>;

type OddsPoint = Pick<Results["points"][number], "turn" | "drawn"> & { playable?: number };

function TurnPicker({ turn, selectTurn }: { turn: number; selectTurn: (turn: number) => void }) {
  return <label className="flex items-center gap-2 text-sm font-semibold">Turn
    <select aria-label="Turn" value={turn} onChange={event => selectTurn(Number(event.target.value))} className="min-h-control min-w-control rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue">
      {Array.from({ length: CARD_RESULTS_TURNS }, (_, index) => index + 1).map(value => <option key={value} value={value}>{value}</option>)}
    </select>
  </label>;
}

function OddsChart({ points, turn, playLabel = "Playable" }: { points: OddsPoint[]; turn: number; playLabel?: string }) {
  const showPlayable = points.some(point => point.playable !== undefined);
  return <section aria-label={showPlayable ? "Draw and play odds by turn" : "Draw odds by turn"} className="rounded-xl border border-ctp-surface1 p-3 sm:p-4">
    <table className="w-full table-fixed border-collapse text-sm tabular-nums">
      <caption className="mb-3 text-left font-semibold">Odds by turn</caption>
      <thead className="text-xs text-ctp-subtext1"><tr>
        <th scope="col" className="w-12 text-left">Turn</th>
        <th scope="col" className="px-2 pb-1 text-left font-medium">Drawn</th>
        {showPlayable && <th scope="col" className="px-2 pb-1 text-left font-medium">{playLabel}</th>}
      </tr></thead>
      <tbody>{points.map(value => <tr key={value.turn} className={turn === value.turn ? "bg-ctp-surface0 font-semibold" : ""}>
        <th scope="row" aria-current={turn === value.turn ? "true" : undefined} className="rounded-l-lg pl-2 text-left">{value.turn}</th>
        {[{ chance: value.drawn, color: "bg-ctp-mauve" }, { chance: value.playable, color: "bg-ctp-blue" }].map(({ chance, color }) => chance === undefined ? null : <td key={color} className="px-2 py-1.5 last:rounded-r-lg">
          <span>{percent(chance)}</span>
          <div aria-hidden="true" className="mt-1 h-1.5 overflow-hidden rounded-full bg-ctp-surface1"><div className={`h-full rounded-full ${color}`} style={{ width: `${chance * 100}%` }} /></div>
        </td>)}
      </tr>)}</tbody>
    </table>
  </section>;
}

export function CardResultsModal({ name, decklist, cardsByName, turn, selectTurn, close }: {
  name: string; decklist: OmnidexDecklist; cardsByName: Map<string, Card>;
  turn: number; selectTurn: (turn: number) => void; close: () => void;
}) {
  const card = cardsByName.get(name);
  const sync = useSyncProgress();
  const [params, setParams] = useSearchParams();
  const heavenly = params.get("heavenly") === "1";
  const guides = [
    { name: "Dungeon Guide", effect: "Advanced the champion" },
    { name: "Liminal Guide", effect: "Returned from the graveyard" },
    { name: "Academy Guide", effect: "Reduced a paid materialization cost" },
    { name: "Flagrant Guide", effect: "Advanced the champion with self-damage" },
    { name: "Heavenly Guide", effect: "Advanced under the opposing-lineage assumption" },
    { name: "Lacunarity Guide", effect: "Sacrificed two Fractal phantasias to materialize" },
    { name: "Ovation Guide", effect: "Requires the opponent to accept materialization" },
    { name: "Morgan, Soul Guide", effect: "Glimpse and combat effects outside this estimate" },
  ].filter(guide => decklist.main.some(line => line.card === guide.name && line.quantity > 0));
  const guidesId = useId();
  const hasHeavenly = guides.some(guide => guide.name === "Heavenly Guide");
  const copies = [...decklist.main, ...decklist.material, ...decklist.sideboard, ...(decklist.song ?? [])].reduce((count, line) => count + (line.card === name ? line.quantity : 0), 0);
  const result = useMemo(() => {
    const lines = (section: OmnidexDecklist["main"]) => section.map(line => ({ name: line.card, quantity: line.quantity }));
    return computeCardResults({ main: lines(decklist.main), material: lines(decklist.material) }, cardsByName, name, heavenly && hasHeavenly);
  }, [name, decklist, cardsByName, heavenly, hasHeavenly]);
  const mainCopies = decklist.main.reduce((count, line) => count + (line.card === name && line.quantity > 0 ? line.quantity : 0), 0);
  const mainSize = decklist.main.reduce((count, line) => count + Math.max(0, line.quantity), 0);
  const opening = inferStartingHandSize(decklist.material.filter(line => line.quantity > 0).map(line => ({ name: line.card })), cardsByName);
  const drawOdds = !result && mainCopies > 0 ? Array.from({ length: CARD_RESULTS_TURNS }, (_, index) => ({
    turn: index + 1,
    drawn: chanceAtLeastOne(mainSize, mainCopies, naturalCardsSeenByTurn(index + 1, opening)),
  })) : null;
  const point = result?.points[turn - 1];
  const blockers = point?.blockers.filter(blocker => blocker.chance > 0).sort((a, b) => b.chance - a.chance) ?? [];
  const [topBlocker] = blockers;
  const example = result?.example;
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
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      {cardImagePath(card) && <div className="mx-auto w-52 max-w-full shrink-0 has-[[role=img]]:hidden sm:mx-0 sm:w-56">
        <CardArtTile card={card} name={name} loading="eager" />
      </div>}
      <div className="min-w-0 flex-1 space-y-3">
        <div className="space-y-1">
          <h3 className="wrap-anywhere text-xl font-semibold">{name}</h3>
          <p className="text-sm text-ctp-subtext1">{copies} {copies === 1 ? "copy" : "copies"} in deck</p>
          {card && <Link to={`/cards/${card.slug}`} className="inline-flex min-h-control items-center text-sm text-ctp-blue hover:underline">View card page</Link>}
        </div>
        {result && point ? (
          <section className="rounded-xl border border-ctp-blue/30 bg-ctp-mantle p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div aria-live="polite" className="min-w-0">
                <p className="text-sm font-medium text-ctp-subtext1">{result.reviewed ? "Playable" : "Access and reserve met"} by turn {turn}</p>
                <p className="mt-0.5 text-4xl font-semibold tabular-nums text-ctp-blue">{percent(point.playable)}</p>
                <p className="mt-2 text-sm text-ctp-subtext1"><strong className="font-semibold tabular-nums text-ctp-text">{percent(point.drawn)}</strong> drawn by turn {turn}</p>
              </div>
              <TurnPicker turn={turn} selectTurn={selectTurn} />
            </div>
            {(result.canUseMemory || result.canUseBanishment) && <p className="mt-2 text-sm text-ctp-subtext1">
              {result.canUseMemory && <span className="mr-3">From memory by turn {turn} · {percent(point.fromMemory)}</span>}
              {result.canUseBanishment && <span>From banishment by turn {turn} · {percent(point.fromBanishment)}</span>}
            </p>}
            {topBlocker && <div className="mt-4 border-t border-ctp-surface1 pt-3 text-sm">
              <h3 className="font-semibold text-ctp-yellow">{topBlocker.key === "element" ? `${result.element} was inactive` : blockerLabels[topBlocker.key]}</h3>
              <p className="mt-1 text-ctp-subtext1">In {percent(topBlocker.chance)} of simulations where the card was {result.canUseMemory || result.canUseBanishment ? "seen or accessible" : "drawn"} but still unplayable by turn {turn}.</p>
            </div>}
          </section>
        ) : drawOdds ? (
          <section className="rounded-xl border border-ctp-mauve/30 bg-ctp-mantle p-3 sm:p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div aria-live="polite">
                <p className="text-sm font-medium text-ctp-subtext1">Drawn by turn {turn}</p>
                <p className="mt-0.5 text-4xl font-semibold tabular-nums text-ctp-mauve">{percent(drawOdds[turn - 1].drawn)}</p>
              </div>
              <TurnPicker turn={turn} selectTurn={selectTurn} />
            </div>
            <p className="mt-3 text-sm text-ctp-subtext1">{mainCopies} of {mainSize} main-deck cards · Opening hand of {opening} · Going first, normal draws only</p>
            {card?.cost_reserve != null && <p className="mt-1 text-sm text-ctp-subtext1">Printed reserve cost {card.cost_reserve}</p>}
            <p className="mt-2 text-sm text-ctp-subtext1">{loading && name === CARD_RESULTS_TARGET ? "Checking for play estimates…" : "Play timing is not modeled for this card in this deck."}</p>
          </section>
        ) : (
          <div className="space-y-1 text-sm text-ctp-subtext1">
            <p>Draw odds apply to cards in the main deck.</p>
            {card?.cost_memory != null && <p>Printed memory cost {card.cost_memory}</p>}
            {card?.cost_reserve != null && <p>Printed reserve cost {card.cost_reserve}</p>}
          </div>
        )}
      </div>
    </div>
    {result && point ? <div className="mt-4 space-y-5">
      <ChampionMessage speaker="Ari" action={guides.length ? { label: "See Guide effects", onClick: () => { const section = document.getElementById(guidesId); section?.focus({ preventScroll: true }); section?.scrollIntoView({ block: "nearest" }); } } : undefined}>
        {topBlocker?.key === "element" ? `By turn ${turn}, the most common blocker after seeing this card was unlocking ${result.element}.`
          : topBlocker?.key === "reserve" ? `By turn ${turn}, the most common blocker after seeing this card was having enough reserve to pay for it.`
          : topBlocker?.key === "hand" ? `By turn ${turn}, seeing a copy didn’t always mean it was in a zone you could play it from.`
          : `This estimate checks when you can access the card and meet its modeled play requirements by turn ${turn}.`}
      </ChampionMessage>
      <OddsChart points={result.points} turn={turn} playLabel={result.reviewed ? "Playable" : "Gates met"} />
      <section className="rounded-xl border border-ctp-surface1 p-3 sm:p-4">
        <table className="w-full table-fixed text-left text-xs tabular-nums sm:text-sm">
          <caption className="mb-2 text-left text-sm font-semibold">Reserve and influence by turn</caption>
          <thead className="text-ctp-subtext1"><tr>
            <th scope="col" className="w-9 pb-2">Turn</th>
            <th scope="col" className="pb-2 pr-1">Reserve available</th>
            <th scope="col" className="pb-2 pr-1">Influence</th>
            {result.reserveAdjusted && <th scope="col" className="pb-2 pr-1">Cost</th>}
            <th scope="col" className="pb-2">Can pay{result.reserveAdjusted ? "" : ` ${result.reserveCost}`}</th>
          </tr></thead>
          <tbody>{result.points.map(value => <tr key={value.turn} className={value.turn === turn ? "bg-ctp-surface0 font-semibold" : ""}>
            <th scope="row" aria-current={value.turn === turn ? "true" : undefined} className="px-1 py-2">{value.turn}</th>
            {[value.resources.reserve, value.resources.influence].map((range, index) => <td key={index} className="pr-1">
              {range ? <>{range.median} <span className="text-ctp-subtext1">({range.low}–{range.high})</span></> : "—"}
            </td>)}
            {result.reserveAdjusted && <td className="pr-1">{value.resources.required ? <>{value.resources.required.median} <span className="text-ctp-subtext1">({value.resources.required.low}–{value.resources.required.high})</span></> : "—"}</td>}
            <td>{value.resources.affordable === null ? "—" : percent(value.resources.affordable)}</td>
          </tr>)}</tbody>
        </table>
        <p className="mt-2 text-xs text-ctp-subtext1">At the first Main phase window. Median (middle 80%). Reserve assumes a play from hand and includes modeled Reservable objects.</p>
      </section>
      <section className="space-y-3 text-sm">
        <h3 className="font-semibold">Resources on turn {turn}</h3>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <div className="rounded-lg bg-ctp-mantle p-3"><dt>Median influence</dt><dd className="text-xl font-semibold tabular-nums">{point.influence?.median ?? "—"}</dd></div>
          <div className="rounded-lg bg-ctp-mantle p-3"><dt>Printed reserve cost</dt><dd className="text-xl font-semibold tabular-nums">{result.reserveCost}</dd></div>
          <div className="rounded-lg bg-ctp-mantle p-3"><dt>{result.element} access</dt><dd className="text-xl font-semibold tabular-nums">{percent(point.element)}</dd></div>
        </dl>
        {result.reviewed && <p className="text-ctp-subtext1">{point.influence ? `Influence range (middle 80%): ${point.influence.low}–${point.influence.high}. Jin Bonus threshold of 4 influence or less met in ${percent(point.influence.bonus)} of playable hands.` : "No playable windows sampled this turn."} No influence required to activate.</p>}
        <p className="text-ctp-subtext1">{Number.isFinite(result.levelRequired) ? `Modeled access at level ${result.levelRequired}.` : `No ${result.element} access along the modeled lineage.`} {result.elementBypass && "The modeled bypass can allow play before element access."} {point.levels.map((chance, level) => `Lv. ${level} ${percent(chance)}`).join(" · ")}</p>
        <p className="text-ctp-subtext1">Floating Memory payment {percent(point.floating)} · Discard {percent(point.discard)}</p>
      </section>
      {point.materialDiscounts.length > 0 && <section className="space-y-2 rounded-xl border border-ctp-surface1 p-3 text-sm sm:p-4">
        <h3 className="font-semibold">Reserve reductions on turn {turn}</h3>
        <ul className="divide-y divide-ctp-surface1">
          {point.materialDiscounts.map(source => <li key={source.name} className="flex flex-wrap justify-between gap-x-3 py-2">
            <span>{source.name} <span className="text-ctp-subtext1">· {source.memory} memory to materialize · −{source.reduction} reserve</span></span>
            <span className="tabular-nums text-ctp-subtext1">{percent(source.chance)} ready</span>
          </li>)}
        </ul>
        <p className="text-xs text-ctp-subtext1">Ready at the first Main phase window. The model pays for these Regalia on spare materializations and saves their reductions for the selected card.</p>
      </section>}
      {guides.length > 0 && <section id={guidesId} tabIndex={-1} className="space-y-2 rounded-xl border border-ctp-surface1 p-3 text-sm sm:p-4">
        <h3 className="font-semibold">Guide effects by turn {turn}</h3>
        {hasHeavenly && <label className="flex min-h-control items-center gap-2">
          <input type="checkbox" checked={heavenly} onChange={event => {
            const next = new URLSearchParams(params);
            if (event.target.checked) next.set("heavenly", "1");
            else next.delete("heavenly");
            setParams(next, { replace: true, preventScrollReset: true });
          }} />
          Assume the opposing lineage meets Heavenly Guide's condition
        </label>}
        <dl className="divide-y divide-ctp-surface1">
          {guides.map(({ name: guide, effect }) => {
            const chance = point.guideEffects.find(value => value.name === guide)?.chance ?? 0;
            const modeled = ["Dungeon Guide", "Liminal Guide", "Academy Guide", "Flagrant Guide", "Heavenly Guide", "Lacunarity Guide"].includes(guide);
            return <div key={guide} className="flex items-start justify-between gap-2 py-2">
              <div><dt className="font-medium">{guide}</dt><dd className="text-xs text-ctp-subtext1">{guide === "Heavenly Guide" && !heavenly ? "Opposing-lineage assumption is off" : effect}</dd></div>
              {modeled && (guide !== "Heavenly Guide" || heavenly) && <dd className="shrink-0 font-semibold tabular-nums">{percent(chance)}</dd>}
            </div>;
          })}
        </dl>
      </section>}
      {example && <section className="rounded-xl border border-ctp-surface1 p-3 text-sm sm:p-4">
        <h3 className="font-semibold">Example window on turn {example.turn}</h3>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-ctp-subtext1">
          {example.discardedFloatingUsed.length > 0 && <>
            <li>Discard {example.discardedFloatingUsed.join(", ")}.</li>
            <li>Use the discarded {example.discardedFloatingUsed.length === 1 ? "card" : "cards"} to pay with Floating Memory.</li>
          </>}
          <li>{name} is available from {example.zone} with {example.influence} influence and {example.reserve} reserve available. Modeled cost {example.requiredReserve} reserve{example.damageCost > 0 && ` and ${example.damageCost} unpreventable champion damage`}.</li>
        </ol>
        {example.guideLevels > 0 && <p className="mt-2 text-ctp-subtext1">Dungeon Guide also advanced the champion in this simulation.</p>}
      </section>}
      {blockers.length > 1 && <section className="text-sm">
        <h3 className="font-semibold">Other blockers when the card is unplayable</h3>
        <ul className="mt-1 space-y-1 text-ctp-subtext1">{blockers.slice(1).map(blocker => <li key={blocker.key}>{blockerLabels[blocker.key]} · {percent(blocker.chance)}</li>)}</ul>
      </section>}
      <section className="text-sm">
        <h3 className="font-semibold">{result.reviewed ? "First playable turn" : "First turn meeting both gates"}</h3>
        <dl className="mt-2 grid grid-cols-5 gap-1 text-center tabular-nums">{result.points.map(value => <div key={value.turn} className="rounded-lg bg-ctp-mantle px-1 py-2">
          <dt className="text-xs text-ctp-subtext1">Turn {value.turn}</dt><dd>{percent(value.firstPlayable)}</dd>
        </div>)}</dl>
        <p className="mt-2 text-ctp-subtext1">Median first qualifying turn · {result.points.find(value => value.playable >= .5)?.turn ?? `Beyond turn ${CARD_RESULTS_TURNS}`}</p>
        <p className="text-ctp-subtext1">No qualifying window through turn {CARD_RESULTS_TURNS} · {percent(1 - result.points[CARD_RESULTS_TURNS - 1].playable)}</p>
      </section>
      <p className="text-xs text-ctp-subtext1">{result.reviewed ? "Jin sequencing estimate" : "Reserve and element estimate. Includes supported printed modifiers and elemental bypasses."} · {result.samples} games · Going first · Opening hand of {result.opening}</p>
    </div> : drawOdds ? <div className="mt-4 space-y-4">
      {!loading && <ChampionMessage speaker="Ari">These odds estimate when you’ll draw the card. Play timing is unavailable for this card in this deck.</ChampionMessage>}
      <OddsChart points={drawOdds} turn={turn} />
    </div> : null}
  </DialogSheet>;
}
