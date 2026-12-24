import { useEffect, useState, useTransition } from 'react';
import { computeJinFuelReport, hasJinFuelSources, type AnalyticsDeck, type Card } from '@gatcg/shared';

type Props = { deck: AnalyticsDeck; cardsByName: Map<string, Card> };
export function useJinFuel({ deck, cardsByName }: Props) {
  const relevant = hasJinFuelSources(deck);
  const [attacks, setAttacks] = useState(true);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ deck: AnalyticsDeck; catalog: Map<string, Card>; attacks: boolean; report: ReturnType<typeof computeJinFuelReport> }>();
  useEffect(() => {
    if (!relevant) return;
    const timer = setTimeout(() => startTransition(() => setResult({ deck, catalog: cardsByName, attacks, report: computeJinFuelReport(deck, cardsByName, attacks) })), 0);
    return () => clearTimeout(timer);
  }, [deck, cardsByName, attacks, relevant]);
  const stale = pending || result?.deck !== deck || result.catalog !== cardsByName || result.attacks !== attacks;
  const report = stale ? undefined : result?.report;
  return { report, attacks, setAttacks, stale };
}
