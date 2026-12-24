import type { DeckBuilderRow } from '../deckbuilder/useDeckBuilderPopulation';
import ManualSwap from './ManualSwap';
import { ResourceFindings, SwapTradeoffs } from './ResourceFindings';
import type { RankingRequest, RankingResponse } from './resourceRanking.worker';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { resourceCohorts, type CalibrationStrategy, packageReport, reportCounts, type Card, type ClusterCardImpact, type ClusterMatchupImpact } from '@gatcg/shared';
import type { DeckWorkspace } from '../deckbuilder/persistence/deckWorkspace';
import CardResult from '../../components/CardResult';
import Panel from '../../components/ui/Panel';
import Button from '../../components/ui/Button';
import DialogSheet from '../../components/ui/DialogSheet';
import { previewReportSwap } from './reportDraft';
import SwapImpactReport from '../analytics/SwapImpactReport';
import { pct, referenceLink, sameElementReferences, swapEvidence, type ComparableDeck, type ReportSwap, type SuggestionGoal } from './reportModel';
import { Link } from 'react-router-dom';

export default function ReportSuggestions({ deck, cards, references, matchups, population, strategies, membership, matchedBuild, impact, ready, onApply }: { strategies?: CalibrationStrategy[]; membership?: Record<string,string>; matchedBuild?: string; population?: DeckBuilderRow[]; impact?: ClusterCardImpact; deck: DeckWorkspace; cards: Map<string, Card>; references: ComparableDeck[]; matchups: ClusterMatchupImpact[]; ready: boolean; onApply: (swap: ReportSwap) => string | null }) {
  const [open, setOpen] = useState(false), [goal, setGoal] = useState<SuggestionGoal>('balanced');
  const [opponent, setOpponent] = useState(''), [preserved, setPreserved] = useState('');
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [locking, setLocking] = useState(false), [results, setResults] = useState<ReportSwap[] | null>(null);
  const [preview, setPreview] = useState<ReportSwap | null>(null), [error, setError] = useState<string | null>(null);
  const [rendering, startTransition] = useTransition();
  const [request, setRequest] = useState<RankingRequest | null>(null);
  const [summary, setSummary] = useState<Extract<RankingResponse, { total: number }> | null>(null);
  const [failure, setFailure] = useState('');
  const cohorts = useMemo(() => ready ? resourceCohorts(deck, deck.championName, population ?? [],
    cards, strategies ?? [], membership ?? {}, matchedBuild) : [], [ready, deck, population, cards, strategies, membership, matchedBuild]);
  const pending = !!request || rendering;
  useEffect(() => {
    startTransition(() => {
      setSummary(null);
      setFailure('');
      setResults(null);
      setRequest({ deck, cards, cohorts, matchedBuild, references: [], goal: 'balanced', locked: new Set(), preserved: '', diagnoseOnly: true });
    });
  }, [deck, cards, cohorts, matchedBuild]);
  useEffect(() => {
    if (!request) return;
    let active = true;
    let worker: Worker | undefined;
    const fail = (message: string) => {
      if (!active) return;
      setFailure(message);
      setRequest(null);
    };
    try {
      worker = new Worker(new URL('./resourceRanking.worker.ts', import.meta.url), { type: 'module' });
      worker.onerror = worker.onmessageerror = () => fail('Could not calculate swaps. Try again.');
      worker.onmessage = ({ data }: MessageEvent<RankingResponse>) => {
        if (!active) return;
        if ('error' in data) return fail(data.error);
        setSummary(data);
        if (request.diagnoseOnly) setRequest(null);
        else if (data.results) {
          setResults(data.results);
          setRequest(null);
        }
      };
      worker.postMessage(request);
    } catch { fail('Could not start calculations. Try again.'); }
    return () => { active = false; worker?.terminate(); };
  }, [request]);
  const packages = packageReport(deck);
  const matchup = matchups.find(row => row.opponentClusterId === opponent);
  const next = useMemo(() => preview ? previewReportSwap(deck, preview, cards) : null, [preview, deck, cards]);
  const evidence = useMemo(() => preview ? swapEvidence(preview, population ?? [], impact,
    preview.referenceId && goal === 'matchup' ? matchup : undefined) : undefined, [preview, population, impact, goal, matchup]);
  const counts = reportCounts(deck.main);
  const afterPackages = next ? packageReport(next) : [];
  const packageChanges = [...new Set([...packages, ...afterPackages].map(row => row.definition.id))].map(id => {
    const before = packages.find(row => row.definition.id === id), after = afterPackages.find(row => row.definition.id === id);
    return { id, label: (before ?? after)!.definition.label, before: before?.checkpoints[1].both ?? 0, after: after?.checkpoints[1].both ?? 0, metBefore: before?.requirementsMet ?? false, metAfter: after?.requirementsMet ?? false };
  });
  function invalidate() { if (!request?.diagnoseOnly) setRequest(null); setResults(null); setError(null); setFailure(''); }
  function calculate() {
    invalidate();
    const candidates = goal === 'balanced' && !references.length && population
      ? sameElementReferences(deck, population, cards) : references;
    setRequest({ deck, cards, references: candidates.slice(0, 12), goal, locked, preserved, matchup, cohorts, matchedBuild, diagnoseOnly: false });
  }
  return <Panel data-component="ReportSuggestions"><h2 className="text-lg font-semibold">Card Impact</h2>
      {pending && request?.diagnoseOnly && <p role="status">Checking resources…</p>}
      {failure && <p role="alert" className="mt-2 text-sm text-ctp-red">{failure}</p>}
      {summary && <ResourceFindings rows={summary.bottlenecks} outcomes={summary.outcomes} />}
    <ManualSwap deck={deck} cards={cards} onPreview={swap => { setPreview(swap); setError(null); }} />
    {!open ? <Button className="mt-3" onClick={() => setOpen(true)}>Suggest improvements</Button> : <>
      <label className="mt-3 block text-sm">Goal<select className="mt-1 min-h-12 w-full rounded border border-ctp-surface1 bg-ctp-base p-2" value={goal} onChange={event => { setGoal(event.target.value as SuggestionGoal); invalidate(); }}><option value="balanced">Balance resource needs</option><option value="consistency">Package consistency</option><option value="matchup">A specific matchup</option><option value="alternatives">Explore comparable alternatives</option></select></label>
      {goal === 'matchup' && <label className="mt-3 block text-sm">Target opponent<select className="mt-1 min-h-12 w-full rounded border border-ctp-surface1 bg-ctp-base p-2" value={opponent} onChange={event => { setOpponent(event.target.value); invalidate(); }}><option value="">Choose an opponent</option>{matchups.map(row => <option key={row.opponentClusterId} value={row.opponentClusterId}>{row.opponentClusterName}</option>)}</select></label>}
      {!!packages.length && <label className="mt-3 block text-sm">Preserve package access<select className="mt-1 min-h-12 w-full rounded border border-ctp-surface1 bg-ctp-base p-2" value={preserved} onChange={event => { setPreserved(event.target.value); invalidate(); }}><option value="">No package locked</option>{packages.map(row => <option value={row.definition.id} key={row.definition.id}>{row.definition.label}</option>)}</select></label>}
      <Button className="mt-3" aria-expanded={locking} onClick={() => setLocking(!locking)}>Lock cards ({locked.size})</Button>
      {locking && <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{[...counts.keys()].map(name => <CardResult key={name} name={name} card={cards.get(name)} selected={locked.has(name)} onSelect={() => { setLocked(previous => { const value = new Set(previous); if (value.has(name)) value.delete(name); else value.add(name); return value; }); invalidate(); }}><p className="mt-2 text-xs">{locked.has(name) ? 'Copies locked' : 'Copies can change'}</p></CardResult>)}</div>}
      <div className="mt-3"><Button variant="primary" disabled={!ready || pending || (goal === 'matchup' && !matchup)} onClick={() => calculate()}>Find changes to test</Button></div>
      {!ready && <p role="status" className="mt-2 text-sm">Waiting for tournament evidence.</p>}
      {pending && !request?.diagnoseOnly && <p role="status">Recalculating suggestions…</p>}
      {results?.length === 0 && <p role="status" className="mt-3">No supported swaps for these constraints.</p>}
      {goal === 'balanced' && !references.length && !!results?.length && <p className="mt-3 text-sm">References · Same champion and elements</p>}
      {results?.map((swap, index) => <article className="mt-4 rounded-xl border border-ctp-surface1 p-3" key={`${swap.cut}:${swap.add}`}><div className="grid max-w-md grid-cols-2 gap-3"><CardResult name={swap.cut} card={cards.get(swap.cut)} newTab><p className="mt-2 font-semibold">Cut 1</p></CardResult><CardResult name={swap.add} card={cards.get(swap.add)} newTab><p className="mt-2 font-semibold">Add 1</p></CardResult></div><p className="mt-3 text-sm font-semibold">#{index + 1} · {swap.reason}</p><SwapTradeoffs changes={swap.tradeoffs ?? []} /><Link className="flex min-h-12 items-center text-sm text-ctp-blue underline" to={referenceLink(swap.referenceId)}>Reference list</Link><Button onClick={() => { startTransition(() => setPreview(swap)); setError(null); }}>Compare swap</Button></article>)}
    </>}
    {preview && next && <DialogSheet title="Compare one-copy swap" onDismiss={() => setPreview(null)} footer={<div>{error && <p role="alert" className="mb-2 text-ctp-red">{error}</p>}<Button variant="primary" onClick={() => { const failure = onApply(preview); if (failure) setError(failure); else setPreview(null); }}>Apply to local draft</Button></div>}>
      <SwapImpactReport baseline={deck} target={next} cardsByName={cards}
        evidence={evidence} />
      {packageChanges.filter(row => row.before !== row.after || row.metBefore !== row.metAfter).map(row => <p key={row.id} className="mt-3 text-sm">{row.label} · access at 10 seen: {pct(row.before)} → {pct(row.after)}</p>)}
    </DialogSheet>}
  </Panel>;
}