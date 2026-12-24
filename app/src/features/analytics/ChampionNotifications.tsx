import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AnalyticsDeck, Card, DeckFormat } from '@gatcg/shared';
import AssociatedCards from '../../components/AssociatedCards';
import CardArtTile from '../../components/CardArtTile';
import CardResult from '../../components/CardResult';
import DisclosureChevron from '../../components/DisclosureChevron';
import Button from '../../components/ui/Button';
import Panel from '../../components/ui/Panel';
import { championNotifications, fuelMetric, type deckReadiness, type Finding } from './championNotifications';
import DefenseReport from './DefenseReport';
import JinFuelReport from './JinFuelReport';
import { useJinFuel } from './useJinFuel';
import RaiDamageReport from './RaiDamageReport';
import RaiDrawReport from './RaiDrawReport';
import RecursionReport from './RecursionReport';
import TonorisDrawReport from './TonorisDrawReport';

type Props = { deck: AnalyticsDeck; cardsByName: Map<string, Card> };
const tones = { Critical: 'danger', Attention: 'warning', Strength: 'success', Opportunity: 'info', Forecast: 'default' } as const;

function Evidence({ evidence, fuel, ...props }: Props & { evidence: Finding['evidence']; fuel: ReturnType<typeof useJinFuel> }) {
  switch (evidence.kind) {
    case 'rai': return <RaiDrawReport cardsByName={props.cardsByName} report={evidence.report} />;
    case 'damage': return <RaiDamageReport {...props} report={evidence.report} />;
    case 'tonoris': return <TonorisDrawReport {...props} report={evidence.report} />;
    case 'defense': return <DefenseReport {...props} report={evidence.report} />;
    case 'reuse': return <RecursionReport {...props} report={evidence.report} />;
    case 'fuel': return <JinFuelReport {...props} fuel={fuel} />;
    case 'cards': return <div className="space-y-4 pt-3">
      {evidence.groups.map(group => <section key={group.label}>
        <h4 className="text-sm font-semibold">{group.label}</h4>
        {group.lines.length ? <AssociatedCards label={group.label} lines={group.lines} cardsByName={props.cardsByName} />
          : <p className="text-sm">None detected</p>}
      </section>)}
      {!!evidence.suggestions?.length && <section>
        <h4 className="mb-2 text-sm font-semibold">Cards to consider</h4>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {evidence.suggestions.map(name => <CardResult key={name} name={name} card={props.cardsByName.get(name)} newTab />)}
        </div>
      </section>}
    </div>;
  }
}

export default function ChampionNotifications({ deck, cardsByName, readiness, format }: Props & { format?: DeckFormat; readiness?: ReturnType<typeof deckReadiness> }) {
  const { findings, lineage, status } = useMemo(() => championNotifications(deck, cardsByName, readiness, format), [deck, cardsByName, readiness, format]);
  const fuel = useJinFuel({ deck, cardsByName });
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string>();
  if (status) return <Panel className="mt-4 break-words"><p role="status">{status}</p></Panel>;
  const champion = lineage.at(-1);
  const branches = new Set(lineage.map(card => card.level)).size !== lineage.length;
  return <section aria-label="Champion notifications" className="my-4 min-w-0 space-y-3" data-component="ChampionNotifications">
    <header className="flex items-center gap-3">
      {champion && <Link to={'/cards/' + champion.slug} aria-label={champion.name} className="w-16 shrink-0 rounded focus-visible:outline-2 focus-visible:outline-ctp-blue">
        <CardArtTile card={champion} name={champion.name} />
      </Link>}
      <div className="min-w-0 break-words">
        <h2 className="text-lg font-semibold">{champion ? 'Champion notifications' : 'Deck notifications'}</h2>
        {champion && <p className="text-sm font-medium">{champion.name} · {champion.element}</p>}
        {lineage.length > 1 && <p className="text-xs text-ctp-subtext1">{branches ? 'Also in Material · ' : ''}{lineage.slice(0, -1).map(card => card.name).join(branches ? ' · ' : ' → ')}</p>}
      </div>
    </header>
    {(all ? findings : findings.slice(0, 4)).map(finding => {
      const expanded = open === finding.id;
      const isFuel = finding.evidence.kind === 'fuel';
      return <Panel key={finding.id} tone={tones[finding.priority]} padding="sm" className="min-w-0 break-words">
        <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : finding.id)}
          className="flex min-h-control w-full items-center justify-between gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-ctp-subtext1">{finding.priority} · {finding.title}</span>
            <strong className="my-1 block tabular-nums">{isFuel ? fuelMetric(fuel.report) : finding.metric}</strong>
            <span className="block text-xs text-ctp-subtext1">{finding.context}{isFuel && (fuel.attacks ? ' · Messenger attacks' : ' · No Messenger attacks')}</span>
          </span>
          <DisclosureChevron className={expanded ? 'rotate-180' : ''} />
        </button>
        {expanded && <div className="mt-3"><Evidence deck={deck} cardsByName={cardsByName} evidence={finding.evidence} fuel={fuel} /></div>}
      </Panel>;
    })}
    {findings.length > 4 && <Button aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : 'Show all ' + findings.length + ' notifications'}
    </Button>}
  </section>;
}
