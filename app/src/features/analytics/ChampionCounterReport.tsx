import { useMemo, useState } from 'react';
import {
  championCounterForecast, counterChampions, defaultCounterScenario,
  type AnalyticsDeck, type Card, type CounterKind,
} from '@gatcg/shared';
import AssociatedCards from '../../components/AssociatedCards';
import Button from '../../components/ui/Button';
import Panel from '../../components/ui/Panel';

type Props = { deck: AnalyticsDeck; cardsByName: Map<string, Card> };
const percent = (p: number) => p > 0 && p < .001 ? '<0.1%' : p < 1 && p > .999 ? '>99.9%' : +(100 * p).toFixed(1) + '%';

function CounterPanel({ kind, deck, cardsByName }: Props & { kind: CounterKind }) {
  const [options, setOptions] = useState(defaultCounterScenario);
  const [open, setOpen] = useState(false);
  const result = useMemo(() => championCounterForecast(kind, deck, cardsByName, options), [kind, deck, cardsByName, options]);
  if (!result) return null;
  if (!result.forecast) return <Panel><p role="status">{result.error}</p></Panel>;
  const { forecast, contributors, champion, regalia, refill, size } = result;
  const { generated, spent, remaining, metrics, seen, thresholds } = forecast;
  const glimmer = kind === 'Glimmer';
  const range = (key: 'seen' | 'sources' | 'deaths' | 'priorSpend', label: string, max: number) =>
    <label className="block">{label} · {Math.min(max, options[key])}
      <input type="range" className="block min-h-control w-full accent-ctp-blue" min={0} max={max}
        value={Math.min(max, options[key])} onChange={event => setOptions({ ...options, [key]: event.currentTarget.valueAsNumber })} />
    </label>;
  const toggle = (key: 'useRegalia' | 'castReaction' | 'lowInfluence', label: string) =>
    <label className="flex min-h-control items-center gap-3">
      <input type="checkbox" checked={options[key]} onChange={event => setOptions({ ...options, [key]: event.currentTarget.checked })} />
      {label}
    </label>;
  const sourceLabel = glimmer ? 'Phantasias in play' : 'Direct haunt cards resolved';
  return <Panel>
    <section aria-label={kind + ' forecast'} className="space-y-3 break-words text-sm tabular-nums">
      <h3 className="text-lg font-semibold">{kind} forecast</h3>
      <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-3">
        <AssociatedCards lines={[{ name: champion, quantity: 1 }]} cardsByName={cardsByName} />
        <div aria-live="polite">
          <p className="text-3xl font-semibold">{remaining.toFixed(2)}</p>
          <p>Average {kind.toLowerCase()} remaining</p>
          <p className="mt-2 text-ctp-subtext1">{glimmer
            ? generated.toFixed(2) + ' gained · ' + spent.toFixed(2) + ' spent'
            : '2 starting · +' + (generated - 2).toFixed(2) + ' gained'}</p>
        </div>
      </div>
      <p>{seen} cards seen · Up to {Math.min(seen, options.sources)} {sourceLabel.toLowerCase()}
        {!glimmer && ' · Up to ' + Math.min(seen, options.deaths) + ' Specter deaths'}
        {regalia && options.useRegalia && ' · ' + regalia}
        {glimmer && options.lowInfluence && ' · Influence ≤4'}
        {glimmer && !!options.priorSpend && ' · ' + options.priorSpend + ' spent before refill'}
        {glimmer && options.castReaction && ' · After cheapest available reaction'}</p>
      {thresholds.map(({ value, chance }) => <div key={value} className="flex items-center gap-3">
        <span>{value}+</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-ctp-surface1">
          <div className="h-full bg-ctp-blue" style={{ width: 100 * chance + '%' }} />
        </div>
        <strong className="w-16 text-right">{percent(chance)}</strong>
      </div>)}
      {glimmer ? <>
        <p>End phase gain · {metrics.replenished.toFixed(2)} {refill && 'with Dreaming Wish'}</p>
        <p>Affordable Reaction Spell at printed cost if reserved · {percent(metrics.ready)}</p>
      </> : <>
        <p>Direct cards +{metrics.direct.toFixed(2)} · Deaths +{metrics.deaths.toFixed(2)}</p>
        <p>Phantasmagoria · {remaining.toFixed(2)} average mill target</p>
        {deck.main.some(line => line.name === "Poitier, Afterlife's Conductor" && line.quantity > 0) &&
          <p>Poitier · {metrics.poitier.toFixed(2)} average Ephemerate cost</p>}
      </>}
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide scenario' : 'Adjust scenario'}</Button>
      {open && <div className="space-y-2">
        {range('seen', 'Main cards seen', size)}
        {range('sources', 'Maximum ' + sourceLabel.toLowerCase(), seen)}
        {glimmer ? <>
          {range('priorSpend', 'Starting glimmer spent', 2)}
          {contributors.some(c => c.name === 'Firebloom Flourish') && toggle('lowInfluence', 'Influence is 4 or less')}
          {toggle('castReaction', 'Reserve and cast the cheapest affordable Reaction Spell')}
        </> : range('deaths', 'Maximum Specter ally deaths', seen)}
        {regalia && toggle('useRegalia', 'Use ' + regalia)}
        <Button variant="ghost" onClick={() => setOptions(defaultCounterScenario)}>Reset scenario</Button>
        {contributors.length > 0 && <AssociatedCards lines={contributors} cardsByName={cardsByName} label={kind + ' scenario cards'} />}
      </div>}
    </section>
  </Panel>;
}

export default function ChampionCounterReport(props: Props) {
  return <>{(Object.keys(counterChampions) as CounterKind[]).map(kind =>
    props.deck.material.some(line => line.quantity > 0 && line.name === counterChampions[kind])
      ? <CounterPanel key={kind} kind={kind} {...props} /> : null)}</>;
}
