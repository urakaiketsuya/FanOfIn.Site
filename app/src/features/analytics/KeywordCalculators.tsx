import { useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { AnalyticsDeck, Card } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import DisclosureChevron from "../../components/DisclosureChevron";
import Button from "../../components/ui/Button";
import Panel from "../../components/ui/Panel";
import { probabilityAtLeast } from "../deckbuilder/synergyReadiness";
import { averagePayoff, keywordOdds, keywordSources, type KeywordSource } from "../deckbuilder/keywordOdds";

const percent = (value: number) => value > 0.9995 && value < 1 - 1e-12 ? ">99.9%" : (value * 100).toFixed(1) + "%";

function Slider({ label, value, min = 0, max, change }: {
  label: string; value: number; min?: number; max: number; change: (n: number) => void;
}) {
  return <label className="block">
    <span className="flex justify-between gap-2">{label}<b>{value}</b></span>
    <input className="block min-h-control w-full accent-ctp-blue" type="range" aria-label={label}
      min={min} max={max} value={value} onChange={event => change(event.currentTarget.valueAsNumber)} />
  </label>;
}

function Scenario({ source, cards }: { source: KeywordSource; cards: Map<string, Card> }) {
  const { card, pool, targets, size, kind } = source;
  const glimpse = kind === "Glimpse";
  const imbue = kind === "Imbue";
  const memory = kind === "Memory";
  const [desired, setDesired] = useState(1);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(targets[0].name);
  const [goal, setGoal] = useState(85);
  const [amount, setAmount] = useState(source.amount);
  const [hand, setHand] = useState(Math.min(6, size));
  const [cost, setCost] = useState(Math.max(0, card.cost_reserve ?? 0));
  const [activations, setActivations] = useState(1);
  const [preview, setPreview] = useState<number>();
  const [removed, setRemoved] = useState(0);
  const [removedHits, setRemovedHits] = useState(0);
  const total = targets.reduce((sum, line) => {
    const matches = pool ? pool.matches(cards.get(line.name)!) : line.name === target;
    return sum + (matches ? line.quantity : 0);
  }, 0);
  const remaining = size - removed;
  const minOut = Math.max(0, removed - (size - total));
  const maxOut = Math.min(removed, total);
  const out = Math.max(minOut, Math.min(maxOut, removedHits));
  const actual = total - out;
  const count = Math.min(preview ?? actual, remaining);
  const inspected = Math.min(remaining, amount * activations);
  const available = Math.min(hand, remaining);
  const blocked = imbue && (cost < amount || available < cost);
  const threshold = Math.min(desired, inspected, source.payoff?.cap ?? inspected);
  const scenario = glimpse ? { kind, amount, activations } as const
    : imbue ? { kind, amount, hand, cost } as const
    : { kind, amount, threshold } as const;
  const outcome = imbue ? "Can pay and imbue" : glimpse ? (pool ? "Reveal hits" : "Target on top")
    : kind === "Scavenge" ? "Scavenge succeeds" : `At least ${threshold} ${threshold === 1 ? "match" : "matches"}`;
  const { chance, minimum } = keywordOdds(remaining, count, goal / 100, scenario);
  const baseline = keywordOdds(remaining, actual, goal / 100, scenario).chance;
  const label = pool?.label ?? target;

  return <article className="min-w-0 rounded-xl bg-ctp-mantle p-3 text-sm">
    <Link to={`/cards/${card.slug}`} className="flex items-center gap-3 rounded-lg focus-visible:outline-2">
      <div className="w-16 shrink-0"><CardArtTile card={card} name={card.name} /></div>
      <div className="min-w-0 break-words"><h4 className="font-semibold">{card.name}</h4>
        <p className="text-xs text-ctp-subtext1">{kind} {amount}{(source.variable || amount !== source.amount) && " (scenario)"} · {label}</p>
      </div>
    </Link>
    <div className="my-3 space-y-2 tabular-nums" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <span>{outcome}</span>
        <strong className="text-xl text-ctp-green">{percent(chance)}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ctp-surface1"><div className="h-full bg-ctp-green" style={{ width: `${100 * chance}%` }} /></div>
      <p className="text-xs text-ctp-subtext1">{count} of {remaining} match · {glimpse
        ? `${inspected} inspected · ${percent(count / remaining)} without Glimpse`
        : imbue ? `${available} other cards in hand · pay ${cost}`
        : `${percent(1 - probabilityAtLeast(remaining, count, inspected, 1))} miss entirely`}</p>
      {source.payoff && <p>Average {source.payoff.label} <b>{averagePayoff(remaining, count, inspected, source.payoff).toFixed(2)}</b></p>}
      {count !== actual && <p>Current mix {percent(baseline)} · preview {count - actual > 0 ? "+" : ""}{count - actual} matches</p>}
      {blocked && <p className="text-ctp-yellow">{cost < amount ? "Too few reserve payments to imbue" : "Too few cards to pay"}</p>}
    </div>
    <Button className="flex w-full items-center justify-between" aria-expanded={open} aria-controls={id}
      aria-label={`What if and optimize ${card.name}`} onClick={() => setOpen(!open)}>
      What if &amp; optimize <DisclosureChevron className={open ? "rotate-180" : ""} />
    </Button>
    <div id={id} hidden={!open} className="mt-3 space-y-2">
      {!pool && <label className="block">Find a card
        <select className="mt-1 min-h-control w-full rounded-lg bg-ctp-surface0 px-2" value={target}
          onChange={event => { setTarget(event.target.value); setPreview(undefined); setRemovedHits(0); }}>
          {targets.map(line => <option key={line.name}>{line.name}</option>)}
        </select>
      </label>}
      {source.variable && kind === "Scavenge" && <Slider label="X" min={0} max={card.name === "Devil's Lifeline" ? 7 : 20}
        value={amount - source.amount} change={x => setAmount(source.amount + x)} />}
      {source.variable && (memory || kind === "Reveal") && <Slider label={memory ? "Random cards in memory" : "Champion level"}
        min={1} max={20} value={amount} change={setAmount} />}
      {source.payoff && <Slider label="Matches needed" min={1} max={Math.min(inspected, source.payoff.cap ?? inspected)} value={threshold} change={setDesired} />}
      {(glimpse || (imbue && source.variable)) && <Slider label={glimpse ? "Cards per Glimpse" : "Imbue X"} min={glimpse ? 0 : 1} max={Math.max(10, source.amount)} value={amount} change={setAmount} />}
      {glimpse ? !pool && <Slider label="Glimpses before next draw" min={1} max={5} value={activations} change={setActivations} /> : imbue && <>
        <Slider label="Other cards in hand" max={Math.min(20, remaining)} value={available} change={setHand} />
        <Slider label="Reserve paid with cards" max={Math.max(10, card.cost_reserve ?? 0)} value={cost} change={setCost} />
      </>}
      <Slider label={imbue ? "In memory or otherwise out" : "Other known cards out"} max={size - 1} value={removed} change={n => { setRemoved(n); setPreview(undefined); }} />
      {removed > 0 && <Slider label="Matches among those cards" min={minOut} max={maxOut} value={out} change={n => { setRemovedHits(n); setPreview(undefined); }} />}
      <Slider label="Matching copies remaining" max={remaining} value={count} change={setPreview} />
      <Slider label="Target chance (%)" min={1} max={100} value={goal} change={setGoal} />
      <p role="status" className="rounded-lg bg-ctp-surface0 p-3">{minimum === null ? `${goal}% unreachable with these settings` :
        `${goal}% needs at least ${minimum} matches in ${remaining} · ${minimum > actual ? `short by ${minimum - actual}` : `${actual - minimum} spare`}`}</p>
      <Button variant="ghost" onClick={() => {
        setTarget(targets[0].name); setGoal(85); setDesired(1); setAmount(source.amount); setHand(Math.min(6, size));
        setCost(Math.max(0, card.cost_reserve ?? 0)); setActivations(1); setPreview(undefined); setRemoved(0); setRemovedHits(0);
      }}>Reset scenario</Button>
    </div>
  </article>;
}


export default function KeywordCalculators({ deck, cardsByName }: { deck: AnalyticsDeck; cardsByName: Map<string, Card> }) {
  const sources = useMemo(() => keywordSources(deck, cardsByName), [deck, cardsByName]);
  if (!sources.length) return null;
  return <Panel data-component="KeywordCalculators">
    <h3 className="font-semibold">Keyword &amp; card odds</h3>
    <p className="mb-3 text-xs text-ctp-subtext1">Source available · random remaining cards · previews leave your deck unchanged</p>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {sources.map(source => <Scenario key={JSON.stringify([source.card.name, source.kind, source.amount, source.pool?.label, source.targets])} source={source} cards={cardsByName} />)}
    </div>
  </Panel>;
}
