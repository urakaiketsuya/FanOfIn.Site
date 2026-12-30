import DisclosureChevron from '../../components/DisclosureChevron';
import { useEffect, useId, useMemo, useState, useTransition } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BUDGET_PRICE_MAX_AGE_DAYS, budgetPricesFresh, budgetShortlist, recommendBudgetDecks, type BudgetDeckData, type BudgetDeckEntry, type BudgetOrder } from '@gatcg/shared';
import { usePublishedData, usePublishedDataStatus } from '../../lib/sync/usePublishedData';
import PublishedSourceStatus from '../../components/PublishedSourceStatus';
import Button from '../../components/ui/Button';
import { Select, TextInput } from '../../components/ui/FormControl';
import { EmptyState } from '../../components/ui/ContentState';
import { useCardCatalog } from '../cards/useCardCatalog';
import { accountApi } from '../../lib/accountApi';
import { formatUsd } from '../../lib/format';
import BudgetDeckCard from './BudgetDeckCard';
import DeckResultsSkeleton from './DeckResultsSkeleton';

const KEY = 'analysis-budget-decks', URL = '/data/analysis/budget-decks.json';
export default function BudgetDecksView() {
  const data = usePublishedData<BudgetDeckData>(KEY, URL);
  const status = usePublishedDataStatus(KEY, URL);
  const catalog = useCardCatalog();
  const cards = useMemo(() => new Map(catalog.map(card => [card.name, card])), [catalog]);
  const [params, setParams] = useSearchParams();
  const rawBudget = params.get('budget-max') ?? '250';
  const maxPrice = rawBudget.trim() ? Number(rawBudget) : NaN;
  const validBudget = Number.isFinite(maxPrice) && maxPrice >= 0;
  const seasons = useMemo(() => {
    const names = new Map<number, string>();
    for (const entry of data?.entries ?? []) {
      if (entry.seasonId != null && entry.seasonName) names.set(entry.seasonId, entry.seasonName);
    }
    return [...names].sort(([a], [b]) => b - a);
  }, [data]);
  const season = seasons.find(([id]) => String(id) === params.get('budget-season'));
  const seasonId = season?.[0];
  const champion = params.get('budget-champion') ?? '';
  const order: BudgetOrder = params.get('budget-sort') === 'price' ? 'price' : 'evidence';
  const showAll = params.get('budget-all') === '1';
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60_000); return () => window.clearInterval(timer); }, []);
  const setFilter = (key: string, value: string) => startTransition(() => setParams(previous => {
    const next = new URLSearchParams(previous);
    next.delete('budget-days');
    if (key === 'budget-season' && !value) next.delete(key);
    else next.set(key, value);
    if (key !== 'budget-all') next.delete('budget-all');
    return next;
  }));
  // Each recommendation already uses the cheapest eligible registration of its build.
  const ranked = useMemo(() => data ? recommendBudgetDecks(data, {
    maxPrice: Number.MAX_SAFE_INTEGER, days: data.historyDays, seasonId, champion, order, now,
  }) : [], [data, seasonId, champion, order, now]);
  const results = validBudget ? ranked.filter(result => result.total <= maxPrice) : [];
  const lowest = ranked.reduce<typeof ranked[number] | undefined>((best, result) =>
    !best || result.total < best.total ? result : best, undefined);
  const shortlist = budgetShortlist(results);
  const visible = showAll ? results : shortlist;
  const champions = useMemo(() => [...new Set(data?.entries.map(e => e.championName))].sort(), [data]);
  const fresh = !!data && budgetPricesFresh(data.pricesAsOf, now);
  const [saveState, setSaveState] = useState<Record<string, { busy?: boolean; id?: string; error?: string }>>({});
  async function save(entry: BudgetDeckEntry) {
    setSaveState(previous => ({ ...previous, [entry.deckId]: { busy: true } }));
    try {
      const session = await accountApi.session();
      if (!session.user) throw new Error('Sign in through Account, then retry here. Your shortlist is kept.');
      const saved = await accountApi.saveDeck({ title: `${entry.championName} · Budget tournament list`, format: entry.format, championName: entry.championName, decklist: entry.decklist, source: { provider: 'manual', externalDeckId: `budget:${entry.deckId}`, label: entry.eventName } });
      setSaveState(previous => ({ ...previous, [entry.deckId]: { id: saved.id } }));
    } catch (reason) { setSaveState(previous => ({ ...previous, [entry.deckId]: { error: reason instanceof Error ? reason.message : 'Could not save this deck. Try again.' } })); }
  }
  return <section className="mt-5" aria-label="Budget deck recommendations">
    <div className="mt-3 grid min-w-0 gap-1 sm:gap-3 sm:grid-cols-[1fr_auto] sm:items-end xl:grid-cols-[auto_1fr_auto] xl:items-end">
      <div className="flex min-w-0 flex-wrap items-end gap-2 sm:col-span-2 xl:col-span-1">
        <label className="flex min-w-24 flex-1 flex-col gap-1 text-sm">Budget (USD)
          <TextInput className="w-full min-w-24 xl:w-32" type="number" inputMode="decimal" min="0" step="0.01" value={rawBudget} aria-invalid={!validBudget} aria-describedby={!validBudget ? 'budget-error' : undefined} onChange={e => setFilter('budget-max', e.target.value)} />
        </label>
        <div role="group" aria-label="Quick budgets" className="flex gap-1">
          {[50, 100, 250, 500].map(amount => <Button key={amount} size="sm" className="min-h-12 min-w-12"
            aria-pressed={maxPrice === amount} variant={maxPrice === amount ? 'primary' : 'secondary'}
            onClick={() => setFilter('budget-max', String(amount))}>${amount}</Button>)}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1 sm:order-last sm:justify-end">
        <Button variant="ghost" className="sm:hidden" aria-expanded={filtersOpen} aria-controls={filtersId}
          onClick={() => setFiltersOpen(open => !open)}>
          Filters · {season?.[1] ?? 'All seasons'}{champion && ` · ${champion}`}{order === 'price' && ' · Price'}
          <DisclosureChevron className={filtersOpen ? 'rotate-180' : ''} />
        </Button>
        <Button variant="ghost" onClick={() => startTransition(() => setParams(previous => {
          const next = new URLSearchParams(previous);
          for (const key of ['budget-max', 'budget-days', 'budget-season', 'budget-champion', 'budget-sort', 'budget-all']) next.delete(key);
          return next;
        }))}>Reset filters</Button>
      </div>
      <div id={filtersId} className={`${filtersOpen ? 'grid' : 'hidden'} min-w-0 grid-cols-1 gap-2 sm:grid sm:grid-cols-3`}>
        <label className="flex min-w-0 flex-col gap-1 text-sm">Champion
          <Select value={champion} onChange={e => setFilter('budget-champion', e.target.value)}>
            <option value="">All champions</option>
            {champion && !champions.includes(champion) && <option value={champion}>{champion}</option>}
            {champions.map(name => <option key={name}>{name}</option>)}
          </Select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">Season
          <Select value={seasonId ?? ''} onChange={e => setFilter('budget-season', e.target.value)}>
            <option value="">All seasons</option>
            {seasons.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm">Sort by
          <Select value={order} onChange={e => setFilter('budget-sort', e.target.value)}>
            <option value="evidence">Best results</option><option value="price">Lowest cost</option>
          </Select>
        </label>
      </div>
    </div>
    {!validBudget && <p id="budget-error" role="alert" className="text-sm text-ctp-red">Enter a budget of zero or more.</p>}
    <PublishedSourceStatus label="Budget decks" status={status} hasData={!!data} />
    {!data && status.phase !== 'error' && <DeckResultsSkeleton />}
    {data && !fresh && <EmptyState title="Fresh prices needed" description={`Recommendations pause when prices are missing or more than ${BUDGET_PRICE_MAX_AGE_DAYS} days old.`} action={<Button onClick={status.retry}>Check for updated data</Button>} />}
    {data && fresh && validBudget && !results.length && <EmptyState title="No winning decks within budget" action={lowest && lowest.total > maxPrice ? <Button onClick={() => setFilter('budget-max', String(lowest.total))}>Set budget to {formatUsd(lowest.total)}</Button> : undefined} />}
    <p role="status" className="my-3 text-sm text-ctp-subtext1">{pending ? 'Recalculating…' : data && fresh && validBudget && results.length ? `${results.length} winning Standard ${results.length === 1 ? 'deck' : 'decks'}${results.length > visible.length ? ` · Showing ${visible.length} picks` : ''}` : ''}</p>
    <div aria-busy={pending} className={`grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 ${pending ? 'opacity-50' : ''}`}>
      {visible.map(result => <BudgetDeckCard key={result.entry.deckId} result={result} budget={maxPrice} cards={cards} onSave={entry => void save(entry)} saving={!!saveState[result.entry.deckId]?.busy} savedId={saveState[result.entry.deckId]?.id} error={saveState[result.entry.deckId]?.error} />)}
    </div>
    {results.length > shortlist.length && <Button className="mt-4" aria-expanded={showAll} onClick={() => setFilter('budget-all', showAll ? '0' : '1')}>{showAll ? 'Show shortlist' : `Show all ${results.length} builds`}</Button>}
    {!!visible.length && <p className="mt-4 text-xs text-ctp-subtext1">Estimates include sideboards · Prices {data?.pricesAsOf?.slice(0, 10)}</p>}
  </section>;
}
