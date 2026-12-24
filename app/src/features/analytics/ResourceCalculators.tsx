import { useId, useMemo, useState } from "react";
import type { Card } from "@gatcg/shared";
import AssociatedCards from "../../components/AssociatedCards";
import DisclosureChevron from "../../components/DisclosureChevron";
import Panel from "../../components/ui/Panel";
import Button from "../../components/ui/Button";
import type { DelugeForecast, NamedLine } from "../../lib/keywordForecast";
import { resourcePools, resourceOdds, type ResourcePool, type ResourceState } from "../deckbuilder/resourceOdds";
import { formatOdds as percent } from "../deckbuilder/keywordOdds";
import { Slider } from "./OddsControls";

function ResourceScenario({ pool, cards }: { pool: ResourcePool; cards: Map<string, Card> }) {
  const reserve = pool.kind === "Reservable";
  const deluge = pool.deluge;
  const initial = { ready: 0, spent: 0, other: 0, draws: reserve ? 10 : 5, cost: 1, goal: 85 };
  const [state, setState] = useState<ResourceState>(initial);
  const [open, setOpen] = useState(false);
  const id = useId();
  const odds = resourceOdds(pool, state);
  const title = deluge ? `Deluge ${deluge.threshold} · ${deluge.element}` : pool.kind;
  const change = (key: keyof ResourceState) => (value: number) => setState(previous => ({
    ...previous, [key]: value,
    ...(["ready", "spent", "other"].includes(key) ? { preview: undefined } : {}),
  }));
  const unit = reserve ? "draws" : "milled";
  const result = deluge ? "Reach Deluge" : reserve ? `Find ${odds.target} Reservable` : `Cover ${odds.target} memory`;
  return <article className="min-w-0 rounded-xl bg-ctp-mantle p-3 text-sm">
    <h4 className="font-semibold">{title}</h4>
    <AssociatedCards lines={open ? pool.cards : pool.cards.slice(0, 3)} cardsByName={cards} label={title} />
    {!open && pool.cards.length > 3 && <p className="text-xs text-ctp-subtext1">+ {pool.cards.length - 3} more sources</p>}
    <div aria-live="polite" className="my-3 space-y-2 tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span>{result} · {odds.draws} {unit}</span><strong className="text-xl text-ctp-green">{percent(odds.chance)}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ctp-surface1">
        <div className="h-full bg-ctp-green" style={{ width: `${odds.chance * 100}%` }} />
      </div>
      <p className="text-xs text-ctp-subtext1">{odds.matches} of {odds.remaining} match · {odds.ready} {reserve ? "awake" : "in graveyard"}</p>
      {reserve ? <p>{Math.max(0, state.cost - odds.ready)} reserve still due before deploying drawn cards</p>
        : !deluge && <p>Average memory covered {odds.expected.toFixed(2)} of {state.cost}</p>}
      {odds.matches !== odds.actual && <p>Current mix {percent(odds.baseline)} · preview {odds.matches - odds.actual > 0 ? "+" : ""}{odds.matches - odds.actual} matches</p>}
    </div>
    {deluge && <div className="mb-3 text-xs text-ctp-subtext1">
      <p>Deck estimate · average {deluge.element} in graveyard</p>
      <div className="mt-1 grid grid-cols-4 gap-1">{deluge.points.map(point =>
        <div key={point.seen}>{point.seen} seen<b className="block text-ctp-text">{point.expected.toFixed(1)}</b></div>)}</div>
    </div>}
    <Button className="flex w-full items-center justify-between" aria-expanded={open} aria-controls={id}
      aria-label={`What if and optimize ${deluge?.cardName ?? title}`} onClick={() => setOpen(!open)}>
      What if &amp; optimize <DisclosureChevron className={open ? "rotate-180" : ""} />
    </Button>
    <div hidden={!open} id={id} className="mt-3 space-y-2">
      {!deluge && <Slider label={reserve ? "Reserve cost" : "Memory cost"} min={1} max={12} value={state.cost} change={change("cost")} />}
      <Slider label={reserve ? "Awake on field" : "Matches in graveyard"} max={pool.matches} value={odds.ready} change={change("ready")} />
      <Slider label={reserve ? "Rested or otherwise out" : "Banished or other matches out"} max={pool.matches - odds.ready} value={odds.spent} change={change("spent")} />
      <Slider label="Nonmatches out" max={pool.size - pool.matches} value={odds.other} change={change("other")} />
      <Slider label={reserve ? "Cards drawn" : "Additional cards milled"} max={odds.remaining} value={odds.draws} change={change("draws")} />
      <Slider label="Matching copies remaining" max={odds.remaining} value={odds.matches} change={change("preview")} />
      <Slider label="Target chance (%)" min={1} max={100} value={state.goal} change={change("goal")} />
      <p role="status" className="rounded-lg bg-ctp-surface0 p-3">{!odds.needed ? "Already covered" : odds.minimum === null
        ? `${state.goal}% unreachable with these settings`
        : `${state.goal}% needs at least ${odds.minimum} matches in ${odds.remaining} · ${odds.minimum > odds.actual ? `short by ${odds.minimum - odds.actual}` : `${odds.actual - odds.minimum} spare`}`}</p>
      <Button variant="ghost" onClick={() => setState(initial)}>Reset scenario</Button>
    </div>
  </article>;
}

export default function ResourceCalculators({ main, cards, champion, classes, forecasts }: {
  main: NamedLine[]; cards: Map<string, Card>; champion: string | null; classes: string[]; forecasts: DelugeForecast[];
}) {
  const pools = useMemo(() => resourcePools(main, cards, champion, classes, forecasts), [main, cards, champion, classes, forecasts]);
  if (!pools.length) return null;
  return <Panel data-component="ResourceCalculators">
    <h3 className="mb-3 font-semibold">Resources &amp; graveyard</h3>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {pools.map(pool => <ResourceScenario key={JSON.stringify([pool.kind, pool.size, pool.matches, pool.cards])} pool={pool} cards={cards} />)}
    </div>
  </Panel>;
}
