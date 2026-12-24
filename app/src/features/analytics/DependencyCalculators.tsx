import { useId, useMemo, useState } from "react";
import type { AnalyticsDeck, Card } from "@gatcg/shared";
import AssociatedCards from "../../components/AssociatedCards";
import DisclosureChevron from "../../components/DisclosureChevron";
import Button from "../../components/ui/Button";
import Panel from "../../components/ui/Panel";
import { dependencies, dependencyOdds, type Dependency } from "../deckbuilder/dependencyOdds";
import { formatOdds } from "../deckbuilder/keywordOdds";
import { Slider } from "./OddsControls";

const roles = {
  Prepare: ["Prepare card", "Counter sources"],
  Empower: ["LV damage spell", "Empower source"],
  Load: ["Ammunition", "Compatible weapon"],
};

function Pair({ group, cards }: { group: Dependency; cards: Map<string, Card> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [target, support] = roles[group.kind];
  const prepare = group.kind === "Prepare";
  const hasMaterialTarget = group.targets.some(line => line.material);
  const hasMaterialSupport = group.support.some(line => line.material);
  const initial = {
    seen: Math.min(10, group.size), goal: 85, materialTarget: hasMaterialTarget,
    ready: Number(!prepare && hasMaterialSupport),
  };
  const [state, setState] = useState(initial);
  const odds = dependencyOdds(group, state);
  const available = group.kind === "Load" ? "Compatible weapon ready" : "Empower available";
  const assumed = [state.materialTarget && `${target} ready`, state.ready > 0 &&
    (prepare ? `${state.ready} counters held` : available)].filter(Boolean);
  return <article className="min-w-0 rounded-xl bg-ctp-mantle p-3 text-sm">
    <h4 className="font-semibold">{group.title}</h4>
    <div className="my-2 grid grid-cols-2 gap-2">
      {[group.targets, group.support].map((lines, index) => {
        const label = index ? support : target;
        return <div key={label} className="min-w-0">
          <h5 className="text-xs text-ctp-subtext1">{label}</h5>
          <AssociatedCards label={label} cardsByName={cards} lines={(open ? lines : lines.slice(0, 1)).map(line => ({
            ...line, detail: [line.material && "Material", prepare && index === 1 && `+${line.value} counters`].filter(Boolean).join(" · "),
          }))} />
          {!lines.length && <p className="mt-2 text-xs text-ctp-yellow">None detected</p>}
          {!open && lines.length > 1 && <p className="text-xs text-ctp-subtext1">+ {lines.length - 1} more</p>}
        </div>;
      })}
    </div>
    <div aria-live="polite" className="mb-3 space-y-2 tabular-nums">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span>Both by {state.seen} seen</span><strong className="text-xl text-ctp-green">{!odds.guaranteed && odds.both >= 0.9995 ? ">99.9%" : formatOdds(odds.both)}</strong>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ctp-surface1">
        <div className="h-full bg-ctp-green" style={{ width: `${100 * odds.both}%` }} />
      </div>
      <p className="text-xs">{target} only {formatOdds(odds.targetOnly)} · {prepare ? "Enough counters" : support} only {formatOdds(odds.supportOnly)}</p>
      {!!assumed.length && <p className="text-xs text-ctp-subtext1">Assuming {assumed.join(" · ")}</p>}
    </div>
    <Button className="flex w-full items-center justify-between" aria-expanded={open} aria-controls={id}
      aria-label={`What if and optimize ${group.title}`} onClick={() => setOpen(!open)}>
      What if &amp; optimize <DisclosureChevron className={open ? "rotate-180" : ""} />
    </Button>
    <div id={id} hidden={!open} className="mt-3 space-y-2">
      <Slider label="Main cards seen" value={state.seen} max={group.size} change={seen => setState({ ...state, seen })} />
      {prepare ? <Slider label="Preparation counters held" value={state.ready} max={group.threshold}
        change={ready => setState({ ...state, ready })} /> : hasMaterialSupport &&
        <label className="flex min-h-control items-center gap-2"><input type="checkbox" checked={Boolean(state.ready)}
          onChange={e => setState({ ...state, ready: Number(e.target.checked) })} />{available}</label>}
      {hasMaterialTarget && <label className="flex min-h-control items-center gap-2"><input type="checkbox" checked={state.materialTarget}
        onChange={e => setState({ ...state, materialTarget: e.target.checked })} />Material {target.toLowerCase()} ready</label>}
      <Slider label="Target chance (%)" min={1} max={100} value={state.goal} change={goal => setState({ ...state, goal })} />
      <p role="status" className="rounded-lg bg-ctp-surface0 p-3">{odds.minimum === null ? `${state.goal}% unreachable with these settings`
        : `${state.goal}% needs ${odds.minimum} Main cards seen`}</p>
      <Button variant="ghost" onClick={() => setState(initial)}>Reset scenario</Button>
    </div>
  </article>;
}

export default function DependencyCalculators({ deck, cards }: { deck: AnalyticsDeck; cards: Map<string, Card> }) {
  const groups = useMemo(() => dependencies(deck, cards), [deck, cards]);
  if (!groups.length) return null;
  return <Panel data-component="DependencyCalculators">
    <h3 className="font-semibold">Card combinations</h3>
    <p className="mb-3 text-xs text-ctp-subtext1">Draw odds assuming costs and triggers are met. Each drawn counter source contributes once.</p>
    <div className="grid items-start gap-3 lg:grid-cols-2">
      {groups.map(group => <Pair key={JSON.stringify(group)} group={group} cards={cards} />)}
    </div>
  </Panel>;
}
