import { useEffect, useMemo, useRef, useState } from 'react';
import { strategyReport } from './strategies';
import { useCardCatalog } from '../cards/useCardCatalog';
import { useSyncProgress } from '../../lib/sync/SyncProvider';
import { encounters } from './encounters';
import { Link } from 'react-router-dom';
import { EVENT_CATEGORY_LABELS, EVENT_CATEGORY_ORDER, type metaFreshness } from '@gatcg/shared';
import ChampionMessage from '../../components/ChampionMessage';
import Button from '../../components/ui/Button';
import { CardIdentity } from '../events/EventReportVisuals';
import { useChampionCardImages } from '../players/useChampionCardImages';

type Prep = ReturnType<typeof metaFreshness>['tournamentPrep'];
type PrepGroup = {
  title: string;
  builds: (Prep['likelyOpponents'][number] | Prep['worthTesting'][number])[];
  empty: string;
  testing: boolean;
};
const percent = (value: number) => `${value.toFixed(1)}%`;

function TierMinimum({ tier, minimum, onChange }: {
  tier: string;
  minimum: number;
  onChange: (matches: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.value = minimum ? String(minimum) : '';
  }, [minimum]);

  return (
    <form className="flex flex-wrap items-end gap-2 sm:max-w-80" onSubmit={event => {
      event.preventDefault();
      const field = input.current;
      if (!field) return;
      const matches = field.value === '' ? 0 : field.valueAsNumber;
      if (!Number.isSafeInteger(matches) || matches < 0) return;
      field.value = matches ? String(matches) : '';
      if (matches !== minimum) onChange(matches);
    }}>
      <label className="min-w-0 flex-1 basis-44 text-sm">
        Minimum matches in {tier}
        <input
          ref={input}
          type="number"
          min={0}
          max={Number.MAX_SAFE_INTEGER}
          step={1}
          inputMode="numeric"
          placeholder="No minimum"
          defaultValue={minimum || ''}
          className="mt-1 block min-h-control w-full rounded border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
        />
      </label>
      <Button type="submit">Apply</Button>
    </form>
  );
}

export default function TournamentPrep({ champion, prep, format, eventTiers, sortTier, onSortTierChange, tierMinMatches, onTierMinimumChange }: {
  champion?: string;
  prep: Prep;
  format: string;
  eventTiers: string[];
  sortTier: string;
  onSortTierChange: (tier: string) => void;
  tierMinMatches: number;
  onTierMinimumChange: (matches: number) => void;
}) {
  const [rounds, setRounds] = useState(6);
  const sortOptions = eventTiers.length ? eventTiers : EVENT_CATEGORY_ORDER;
  const sortLabel = EVENT_CATEGORY_LABELS[sortTier];
  const { likelyOpponents, worthTesting } = prep;
  const featured = likelyOpponents[0];
  const featuredDeck = format === 'standard' && featured?.deckHash;
  const images = useChampionCardImages([...likelyOpponents, ...worthTesting].map(build => build.champion));
  const groups: PrepGroup[] = [
    { title: 'Expected matchups by build', builds: likelyOpponents, empty: 'No classified decks in this scope.', testing: false },
    { title: 'Worth testing', builds: worthTesting, empty: tierMinMatches
      ? `No eligible decks have at least ${tierMinMatches.toLocaleString()} matches in ${sortLabel}.`
      : 'No build scored above 50% with at least 20 recorded matches.', testing: true },
  ];

  return (
    <section aria-labelledby="tournament-prep-heading" className="space-y-4">
      <h2 id="tournament-prep-heading" className="text-xl font-semibold">Tournament prep</h2>
      {prep.decks > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="min-w-0 flex-1 basis-44 text-ctp-subtext1">
            Random pairings{champion ? ` against ${champion} only` : ''}
          </p>
          <label>Rounds
            <select className="ml-2 min-h-control rounded border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
              value={rounds} onChange={event => setRounds(Number(event.target.value))}>
              {Array.from({ length: 15 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
            </select>
          </label>
        </div>
      )}
      {prep.decks > 0 && <StrategyMatchups field={prep.field} rounds={rounds} />}
      <div className="grid gap-5 lg:grid-cols-2">
        {groups.map(({ title, builds, empty, testing }) => (
          <div key={title} className="min-w-0 space-y-2">
            <h3 className="font-semibold">{title}</h3>
            {testing && (
              <label className="block text-sm sm:max-w-80">
                Sort by adjusted match score
                <select
                  className="mt-1 block min-h-control w-full rounded border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
                  value={sortOptions.includes(sortTier) ? sortTier : ''}
                  onChange={event => onSortTierChange(event.target.value)}
                >
                  <option value="">Combined results</option>
                  {sortOptions.map(tier => <option key={tier} value={tier}>{EVENT_CATEGORY_LABELS[tier]}</option>)}
                </select>
              </label>
            )}
            {testing && sortTier && (
              <TierMinimum key={sortTier} tier={sortLabel} minimum={tierMinMatches} onChange={onTierMinimumChange} />
            )}
            {builds.length === 0 ? <p className="text-sm text-ctp-subtext1">{empty}</p> : (
              <ul className="grid gap-2">
                {builds.map(build => {
                  const hasExactReport = format === 'standard' && !!build.deckHash;
                  const deckUrl = hasExactReport && build.deckHash
                    ? `/decks/${encodeURIComponent(build.deckHash)}?tab=performance`
                    : `/archetypes/${encodeURIComponent(build.id)}?tab=report`;
                  const reportLabel = hasExactReport ? 'Deck report' : 'Build report';
                  return (
                    <li key={build.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-center gap-2 rounded-xl bg-ctp-mantle p-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                      <div className="min-w-0 space-y-2">
                        <CardIdentity name={build.champion} card={images.get(build.champion)} />
                        <p className="break-words text-sm font-semibold">{build.name}</p>
                        <p className="text-sm text-ctp-subtext1">
                          {testing ? `${percent(build.adjustedScore * 100)} combined adjusted match score · ${build.matches.toLocaleString()} matches` : `${percent(build.share)} of public lists · ${build.count.toLocaleString()} decks`}
                        </p>
                        {!testing && <EncounterOdds share={build.share} rounds={rounds} />}
                        {sortTier && 'tierAdjustedScore' in build && (
                          <p className="text-sm font-medium text-ctp-text">
                            {build.tierAdjustedScore === null
                              ? `${sortLabel} · No recorded matches`
                              : `${sortLabel} · ${percent(build.tierAdjustedScore * 100)} adjusted match score`}
                          </p>
                        )}
                        {'matchesByTier' in build && (
                          <ul aria-label="Match records by event tier" className="flex flex-wrap gap-2">
                            {build.matchesByTier.map(({ tier, matches, wins, losses, ties }) => (
                              <li key={tier} className="rounded-md bg-ctp-surface0 px-2 py-1 text-xs text-ctp-text">
                                {EVENT_CATEGORY_LABELS[tier] ?? tier}{' '}
                                <strong className="tabular-nums">{matches.toLocaleString()}</strong> {matches === 1 ? 'match' : 'matches'}
                                <span aria-hidden="true" className="whitespace-nowrap tabular-nums">
                                  {' · '}{wins.toLocaleString()}–{losses.toLocaleString()}–{ties.toLocaleString()} W–L–D
                                </span>
                                <span className="sr-only">
                                  {', '}{wins.toLocaleString()} wins, {losses.toLocaleString()} losses, {ties.toLocaleString()} draws
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <Link to={deckUrl} aria-label={`${build.name} ${reportLabel}`} className="inline-flex min-h-control items-center justify-center rounded-lg border border-ctp-surface1 px-3 text-sm font-semibold text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue">
                        {reportLabel}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
            {!testing && featured && <ChampionMessage speaker="Diana" action={{
              label: featuredDeck ? `View a ${featured.champion} deck` : 'Explore the build',
              to: featuredDeck ? `/decks/${encodeURIComponent(featuredDeck)}` : `/archetypes/${encodeURIComponent(featured.id)}?tab=report`,
            }}>
              {featured.name} is the most common classified build in this public decklist sample.
            </ChampionMessage>}
          </div>
        ))}
      </div>
    </section>
  );
}

function EncounterOdds({ share, rounds }: { share: number; rounds: number }) {
  const { expected, atLeastOnce } = encounters(share, rounds);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-between gap-1 text-sm tabular-nums">
        <span><strong className="text-ctp-blue">{percent(atLeastOnce)}</strong> to face at least once</span>
        <span>{expected.toFixed(2)} expected matches</span>
      </div>
      <div aria-hidden="true" className="h-2 rounded-full bg-ctp-surface0">
        <div className="h-full rounded-full bg-ctp-blue" style={{ width: `${atLeastOnce}%` }} />
      </div>
    </div>
  );
}

function StrategyMatchups({ field, rounds }: { field: Prep['field']; rounds: number }) {
  const cards = useCardCatalog();
  const { phase } = useSyncProgress();
  const { analyzed, rows } = useMemo(() => strategyReport(field, cards), [field, cards]);
  if (!analyzed) return <p role="status" className="text-sm">
    {!cards.length && (phase === 'idle' || phase === 'syncing')
      ? 'Loading card rules…' : 'Strategy estimates unavailable for these lists.'}
  </p>;
  return (
    <section aria-label="Expected matchups by strategy" className="space-y-2">
      <h3 className="font-semibold">Expected matchups by strategy</h3>
      <p className="text-sm text-ctp-subtext1">
        Estimated from {analyzed.toLocaleString()} of {field.decks.length.toLocaleString()} public lists · Strategies can overlap
      </p>
      <div className="grid gap-3 lg:grid-cols-3">
        {rows.map(row => (
          <article key={row.name} className="min-w-0 space-y-2 rounded-xl bg-ctp-mantle p-3">
            <h4 className="font-semibold">{row.name}</h4>
            <p className="text-sm text-ctp-subtext1">{row.signal}</p>
            <EncounterOdds share={row.share} rounds={rounds} />
            <p className="text-sm">{percent(row.share)} of analyzed lists · {row.count.toLocaleString()} decks</p>
            {row.example && <CardIdentity name={row.example} card={cards.find(card => card.name === row.example)} />}
          </article>
        ))}
      </div>
    </section>
  );
}
