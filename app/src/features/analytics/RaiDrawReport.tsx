import { type computeRaiDrawReport, type Card } from '@gatcg/shared';
import Panel from '../../components/ui/Panel';
import ForecastResult, { ForecastRange } from './ForecastResult';

export default function RaiDrawReport({ cardsByName, report }: { cardsByName: Map<string, Card>; report: ReturnType<typeof computeRaiDrawReport> }) {
  if (!report || report.status !== 'ready') return null;
  return <Panel data-component="RaiDrawReport">{<ForecastResult title="Draw" context="Unopposed · going first" cards={report.sources} cardsByName={cardsByName}>
    <p className="text-sm">Cards seen</p><ForecastRange early={report.points[2].seenRange} late={report.points[4].seenRange} unit="cards" />
    <dl className="mt-4 space-y-2 text-xs">{(['hand', 'memory'] as const).map(zone => <div key={zone} className="flex flex-wrap justify-between gap-2"><dt>{zone === 'hand' ? 'Hand' : 'Memory'} · turn 5 avg.</dt><dd className="tabular-nums">{report.points[4][zone].toFixed(1)}</dd></div>)}</dl>
  </ForecastResult>}</Panel>;
}
