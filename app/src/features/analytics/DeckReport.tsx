import ChampionNotifications from './ChampionNotifications';
import type { ReactNode } from 'react';
import EffectAccessReport from './EffectAccessReport';
import { useMemo } from 'react';
import type { AnalyticsDeck, Card, DeckFormat } from '@gatcg/shared';
import DamageStatisticalReport from './DamageStatisticalReport';
import CardScenarios from './CardScenarios';
import CombatAccessReport from './CombatAccessReport';
import { computeAggressionForecast } from '../../lib/aggressionForecast';
import Panel from '../../components/ui/Panel';

/** Automatic reports accept deck/catalog data only, never calculator state. */
export default function DeckReport({ deck, cardsByName, format, children }: {
  deck: AnalyticsDeck; cardsByName: Map<string, Card>; format?: DeckFormat; children?: ReactNode;
}) {
  const forecast = useMemo(() => computeAggressionForecast(deck.main, cardsByName, deck.material), [deck.main, deck.material, cardsByName]);
  return <div data-component="DeckReport" className="mt-4 space-y-4">
    <ChampionNotifications format={format} deck={deck} cardsByName={cardsByName} />
    {children}
    {forecast.audit.some(row => row.status !== 'excluded' && cardsByName.has(row.name)) && <Panel><DamageStatisticalReport forecast={forecast} cardsByName={cardsByName} /></Panel>}
    <CombatAccessReport deck={deck} cardsByName={cardsByName} />
    <EffectAccessReport deck={deck} cardsByName={cardsByName} />
    <CardScenarios deck={deck} cardsByName={cardsByName} />
  </div>;
}
