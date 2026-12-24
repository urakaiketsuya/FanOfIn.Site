import { useMemo, useState } from 'react';
import {
  championCounterForecast, counterChampions, defaultCounterScenario,
  counterProfiles, profileForecast, type CounterProfile, type AnalyticsDeck, type Card, type CounterKind,
} from '@gatcg/shared';
import AssociatedCards from '../../components/AssociatedCards';
import DisclosureChevron from '../../components/DisclosureChevron';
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
  const { metrics, seen } = forecast;
  const glimmer = kind === 'Glimmer';
  const range = (key: 'seen' | 'sources' | 'deaths' | 'priorSpend' | 'memory' | 'reserve', label: string, max: number) =>
    <label className="block">{label} · {Math.min(max, options[key])}
      <input type="range" className="block min-h-control w-full accent-ctp-blue" min={0} max={max}
        value={Math.min(max, options[key])} onChange={event => setOptions({ ...options, [key]: event.currentTarget.valueAsNumber })} />
    </label>;
  const toggle = (key: 'useRegalia' | 'castReaction' | 'lowInfluence' | 'rested' | 'cursed' | 'replay', label: string) =>
    <label className="flex min-h-control items-center gap-3">
      <input type="checkbox" checked={options[key]} onChange={event => setOptions({ ...options, [key]: event.currentTarget.checked })} />
      {label}
    </label>;
  const sourceLabel = glimmer ? 'Phantasias in play' : 'Direct haunt cards resolved';
  return <Panel>
    <section aria-label={kind + ' forecast'} className="space-y-3 break-words text-sm tabular-nums">
      <Balance title={kind} unit={kind.toLowerCase()} champion={champion} cardsByName={cardsByName} forecast={forecast} />
      <p>{seen} cards seen · Up to {Math.min(seen, options.sources)} {sourceLabel.toLowerCase()}
        {!glimmer && ' · Up to ' + Math.min(seen, options.deaths) + ' Specter deaths'}
        {regalia && options.useRegalia && ' · ' + regalia}
        {glimmer && ' · Up to ' + Math.min(seen, options.memory) + ' in memory'}
        {glimmer && options.rested && !(regalia && options.useRegalia) && ' · Rested'}
        {!glimmer && options.replay && ' · Replay with ' + options.reserve + ' reserve'}
        {glimmer && options.lowInfluence && ' · Influence ≤4'}
        {glimmer && !!options.priorSpend && ' · ' + options.priorSpend + ' spent before refill'}
        {glimmer && options.castReaction && ' · After cheapest available reaction'}</p>
      {glimmer ? <>
        <p>End phase gain · {metrics.replenished.toFixed(2)} {refill && 'with Dreaming Wish'}</p>
        <p>Affordable memory Reaction · {percent(metrics.ready)}</p>
        <p>Memory defense · {metrics.prevented.toFixed(2)} prevented vs 7 damage</p>
        <p>Recovery vs two allies · {metrics.recovered.toFixed(2)} of 9 damage</p>
      </> : <>
        <p>Direct cards +{metrics.direct.toFixed(2)} · Deaths +{metrics.deaths.toFixed(2)}</p>
        <p>Haunt replay with {options.reserve} reserve · {percent(metrics.replayable)}
          {options.replay && ' · +' + metrics.replayGain.toFixed(2)} </p>
        <p>Mill from unseen cards · {metrics.mill.toFixed(2)} cards · {metrics.milledSpecters.toFixed(2)} Specters</p>
        <p>Mill a Specter with Ephemerate text · {percent(metrics.ephemerate)}</p>
        <p>Curse seen · {percent(metrics.curse)}</p>
        {result.monarch && <p>Advanced card seen without a lineage Curse · {percent(metrics.risk)} · 7 damage per play</p>}
        {deck.main.some(line => line.name === "Poitier, Afterlife's Conductor" && line.quantity > 0) &&
          <p>Poitier · {metrics.poitier.toFixed(2)} average Ephemerate cost</p>}
      </>}
      <ScenarioButton open={open} toggle={() => setOpen(!open)} />
      {open && <div className="space-y-2">
        {range('seen', 'Main cards seen', size)}
        {range('sources', 'Maximum ' + sourceLabel.toLowerCase(), seen)}
        {glimmer ? <>
          {range('memory', 'Cards held in memory', seen)}
          {toggle('rested', 'Champion rested before Scepter')}
          {range('priorSpend', 'Starting glimmer spent', 2)}
          {contributors.some(c => c.name === 'Firebloom Flourish') && toggle('lowInfluence', 'Influence is 4 or less')}
          {toggle('castReaction', 'Reserve and cast the cheapest affordable Reaction Spell')}
        </> : <>
          {range('deaths', 'Maximum Specter ally deaths', seen)}
          {range('reserve', 'Reserve for Ephemerate', 2)}
          {toggle('replay', 'Replay one resolved haunt action before milling')}
          {result.monarch && toggle('cursed', 'Curse already in lineage')}
        </>}
        {regalia && toggle('useRegalia', 'Use ' + regalia)}
        <Button variant="ghost" onClick={() => setOptions(defaultCounterScenario)}>Reset scenario</Button>
        {contributors.length > 0 && <AssociatedCards lines={contributors} cardsByName={cardsByName} label={kind + ' scenario cards'} />}
      </div>}
    </section>
  </Panel>;
}


function Balance({ title, unit, champion, cardsByName, forecast, summaryOnly }: {
  summaryOnly?: boolean;
  title: string; unit: string; champion: string; cardsByName: Map<string, Card>;
  forecast: NonNullable<ReturnType<typeof profileForecast>['forecast']>;
}) {
  const { remaining, generated, spent, thresholds } = forecast;
  return <>
      <h3 className="text-lg font-semibold">{title} forecast</h3>
      <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-3">
        <AssociatedCards lines={[{ name: champion, quantity: 1 }]} cardsByName={cardsByName} />
        <div aria-live="polite">
          <p className="text-3xl font-semibold">{remaining.toFixed(2)}</p>
          <p>Average {unit}{!summaryOnly && ' remaining'}</p>
          {!summaryOnly && <p className="mt-2 text-ctp-subtext1">{unit !== 'haunt'
            ? generated.toFixed(2) + ' gained · ' + spent.toFixed(2) + ' spent'
            : '2 starting · +' + (generated - 2).toFixed(2) + ' gained'}</p>}
        </div>
      </div>
      {thresholds.map(({ value, chance }) => <div key={value} className="flex items-center gap-3">
        <span>{value}+</span>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-ctp-surface1">
          <div className="h-full bg-ctp-blue" style={{ width: 100 * chance + '%' }} />
        </div>
        <strong className="w-16 text-right">{percent(chance)}</strong>
      </div>)}
  </>;
}

function ScenarioButton({ open, toggle }: { open: boolean; toggle: () => void }) {
  return <Button aria-expanded={open} onClick={toggle} className="inline-flex items-center gap-2">
    {open ? 'Hide scenario' : 'Adjust scenario'}
    <DisclosureChevron className={open ? 'rotate-180' : ''} />
  </Button>;
}

function ProfilePanel({ deck, cardsByName, profile }: Props & { profile: CounterProfile }) {
  const [input, setInput] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(false);
  const result = useMemo(() => profileForecast(profile, deck, cardsByName, input), [profile, deck, cardsByName, input]);
  if (!result.forecast) return <Panel><p role="status">{result.error}</p></Panel>;
  const { controls, values, forecast, contributors, programs, access } = result;
  const summary = controls.flatMap(({ key, label, toggle }) => {
    if (toggle) return values[key] ? [label] : [];
    return [label + ' ' + values[key]];
  });
  return <Panel>
    <section aria-label={profile.title + ' forecast'} className="space-y-3 break-words text-sm tabular-nums">
      <Balance summaryOnly={profile.summaryOnly} title={profile.title} unit={profile.unit} champion={profile.champion} cardsByName={cardsByName} forecast={forecast} />
      {profile.materialSource && <p className="font-medium">{profile.materialSource} · {values.active ? 'Active' : 'Inactive'}</p>}
      {!!access?.length && <div className="space-y-2 rounded-lg bg-ctp-surface0 p-3">
        <p className="font-medium">At least one in {forecast.seen} cards</p>
        {access.map(row => <div key={row.label} className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span>{row.label} · {row.copies}/{row.size} ({percent(row.copies / row.size)})</span>
          <strong>{percent(row.chance)}</strong>
        </div>)}
      </div>}
      {programs && <div className="rounded-lg bg-ctp-surface0 p-3" aria-live="polite">
        <p className="font-semibold">Programs · {programs.copies}/{programs.size} Main ({percent(programs.copies / programs.size)})</p>
        <p className="mt-1 text-xs">Programs seen in {values.seen} Main cards</p>
        <dl className="mt-2 grid grid-cols-3 gap-1 text-center">
          {([['None', programs.none], ['One', programs.one], ['Two or more', programs.twoPlus]] as const).map(([label, chance]) =>
            <div key={label}><dt className="text-xs">{label}</dt><dd className="font-semibold">{percent(chance)}</dd></div>)}
        </dl>
      </div>}
      {Object.entries(forecast.metrics).map(([label, value]) =>
        <p key={label}>{label} · <strong>{label.includes('chance') ? percent(value) : +value.toFixed(2)}</strong></p>)}
      {!open && <p className="text-xs text-ctp-subtext1">{summary.join(' · ')}</p>}
      <ScenarioButton open={open} toggle={() => setOpen(!open)} />
      {open && <div className="space-y-2">
        {controls.map(({ key, label, max, toggle }) => toggle
          ? <label key={key} className="flex min-h-control items-center gap-3">
              <input type="checkbox" checked={!!values[key]} onChange={e => setInput({ ...input, [key]: Number(e.target.checked) })} />
              {label}
            </label>
          : <label key={key} className="block">{label} · {values[key]}
              <input type="range" className="block min-h-control w-full accent-ctp-blue" min={0} max={max}
                value={values[key]} onChange={e => setInput({ ...input, [key]: e.target.valueAsNumber })} />
            </label>)}
        <Button variant="ghost" onClick={() => setInput({})}>Reset scenario</Button>
        {profile.materialSource && <AssociatedCards lines={[{ name: profile.materialSource, quantity: 1 }]} cardsByName={cardsByName} />}
        {contributors.length > 0 && <AssociatedCards lines={contributors} cardsByName={cardsByName} label={profile.title + ' sources'} />}
      </div>}
    </section>
  </Panel>;
}

export default function ChampionCounterReport(props: Props) {
  const profiles = useMemo(() => counterProfiles(props.deck, props.cardsByName), [props.deck, props.cardsByName]);
  return <>
    {(Object.keys(counterChampions) as CounterKind[]).map(kind =>
      props.deck.material.some(line => line.quantity > 0 && line.name === counterChampions[kind])
        ? <CounterPanel key={kind} kind={kind} {...props} /> : null)}
    {profiles.map(profile => <ProfilePanel key={profile.champion} profile={profile} {...props} />)}
  </>;
}
