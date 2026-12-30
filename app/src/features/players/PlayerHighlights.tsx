import { signedPercent } from "../../lib/signedPercent";
import ArtTagIcon from '../cards/ArtTagIcon';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { BestPlayersData, Card } from '@gatcg/shared';
import CardArtTile from '../../components/CardArtTile';
import PublishedSourceStatus from '../../components/PublishedSourceStatus';
import { usePublishedData, usePublishedDataStatus } from '../../lib/sync/usePublishedData';
import { useSyncProgress } from '../../lib/sync/SyncProvider';
import { useDeckCardIndexData } from '../archetypes/data';
import { playerRankings } from '../best-players/playerRankings';
import { useArtTagImages, useCardTags } from '../cards/cardTags';
import { tagGalleryUrl } from '../cards/tagUi';
import { useCardsByNames } from '../events/useCardsByNames';
import { useDeckPopularityIndexData } from '../topdecks/data';
import { useOmnidexIndex, useOmnidexIndexStatus } from '../tournaments/data';
import { playerArtTags } from './artTagReport';
import { overviewPatterns } from './cardPatternReport';

const titles = { signatures: 'Signature cards', art: 'Top art tags', rankings: 'Best card rankings' };

function Highlight({ view, scope, children }: { view: keyof typeof titles; scope: string; children: ReactNode }) {
  const query = new URLSearchParams({ tab: 'cards', 'cards-view': view });
  if (view === 'rankings') {
    query.set('rank-format', 'standard');
    query.set('rank-season', 'all');
  } else {
    query.set('cards-format', 'standard');
    query.set('cards-section', 'main');
    query.set('cards-champion', '');
  }
  return <section className="min-w-0">
    <h3><Link to={`?${query}`} className="flex min-h-control items-center justify-between rounded font-semibold text-ctp-blue hover:underline focus-visible:outline-2">
      {titles[view]} <span aria-hidden="true">→</span>
    </Link></h3>
    <p className="mb-1 text-xs text-ctp-subtext1">{scope}</p>
    {children}
  </section>;
}

function CardRow({ name, card, value }: { name: string; card?: Card; value: string }) {
  const content = <>
    {card && <div className="w-8 shrink-0 has-[[role=img]]:hidden" aria-hidden="true"><CardArtTile name={name} card={card} /></div>}
    <span className="min-w-0 flex-1 break-words">{name}</span>
    <strong className="shrink-0 text-ctp-text">{value}</strong>
  </>;
  const row = 'flex min-h-control items-center gap-2 rounded py-1';
  return card ? <Link to={`/cards/${card.slug}`} className={`${row} hover:text-ctp-blue focus-visible:outline-2`}>{content}</Link>
    : <div className={row}>{content}</div>;
}

export default function PlayerHighlights({ playerId }: { playerId: number }) {
  const index = useDeckCardIndexData(), popularity = useDeckPopularityIndexData(), events = useOmnidexIndex();
  const indexStatus = usePublishedDataStatus('analysis-deck-card-index', '/data/analysis/deck-card-index.json');
  const popularityStatus = usePublishedDataStatus('analysis-deck-popularity-index', '/data/analysis/deck-popularity-index.json');
  const eventStatus = useOmnidexIndexStatus();
  const rankings = usePublishedData<BestPlayersData>('analysis-best-players', '/data/analysis/best-players.json');
  const rankingStatus = usePublishedDataStatus('analysis-best-players', '/data/analysis/best-players.json');
  const { lookup, status } = useCardTags();
  const images = useArtTagImages(lookup);
  const { phase } = useSyncProgress();
  const report = useMemo(() => {
    if (!index || !popularity || !events) return;
    const asOf = [index.generatedAt, popularity.generatedAt, events.generatedAt].sort()[0];
    return overviewPatterns(index, popularity.entries, events.events, playerId, asOf);
  }, [index, popularity, events, playerId]);
  const best = useMemo(() => playerRankings(
    rankings?.rankings.filter(g => g.format === 'standard' && g.seasonId === null) ?? [], playerId,
  ).slice(0, 3), [rankings, playerId]);
  const cards = useCardsByNames([...(report?.rows.map(r => r.name) ?? []), ...best.map(r => r.group.card)]);
  const art = useMemo(() => report && lookup && playerArtTags(report.rows, cards, lookup), [report, lookup, cards]);

  return <section aria-label="Player highlights" className="mt-5 border-y border-ctp-surface1 py-3 text-sm tabular-nums">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h2 className="text-lg font-semibold">Player highlights</h2>
      <span className="text-xs text-ctp-subtext1">Standard · All champions</span>
    </div>
    <PublishedSourceStatus label="Deck cards" status={indexStatus} hasData={!!index} />
    <PublishedSourceStatus label="Deck results" status={popularityStatus} hasData={!!popularity} />
    <PublishedSourceStatus label="Events" status={eventStatus} hasData={!!events} />
    <div className="grid gap-x-6 gap-y-2 md:grid-cols-3">
      <Highlight view="signatures" scope="Main · 90-day inclusion vs. other players">
        {report && report.signatures.length > 0 && <p className="text-xs text-ctp-subtext1">{report.recent} decks vs. {report.peers.toLocaleString()} peers’ decks</p>}
        {report && (report.signatures.length ? report.signatures.map(row =>
          <CardRow key={row.name} name={row.name} card={cards.get(row.name)} value={signedPercent(row.delta)} />)
          : <p>{report.recent < 3 ? `${report.recent}/3 recent decks required`
            : report.peers < 10 ? 'Too few other decks to compare.' : 'No standout choices.'}</p>)}
      </Highlight>
      <Highlight view="art" scope="Main · All time · Estimated">
        <PublishedSourceStatus label="Art tags" status={status} hasData={!!lookup} />
        {art && (!art.total ? <p>No public main decks.</p>
          : !cards.size && phase !== 'done' ? <p role="status">{phase === 'error' ? 'Card catalog unavailable.' : 'Loading cards…'}</p>
          : <>
            {art.ranked.slice(0, 3).map(([tag, count]) =>
              <Link key={tag} to={tagGalleryUrl(tag)} className="flex min-h-control items-center justify-between gap-2 rounded hover:text-ctp-blue focus-visible:outline-2">
                <ArtTagIcon tag={tag} image={images.get(tag)} />
                <span className="min-w-0 flex-1 break-words text-ctp-blue">{tag}</span>
                <strong className="shrink-0">{count} {count === 1 ? 'copy' : 'copies'}</strong>
              </Link>)}
            <p className="text-xs text-ctp-subtext1">{art.tagged}/{art.total} copies tagged</p>
          </>)}
      </Highlight>
      <Highlight view="rankings" scope="All time · Rank among players">
        <PublishedSourceStatus label="Card rankings" status={rankingStatus} hasData={!!rankings} />
        {rankings && !best.length && <p>No qualifying rankings.</p>}
        {best.map(({ group, player }) =>
          <CardRow key={group.card} name={group.card} card={cards.get(group.card)} value={`#${player.rank}`} />)}
      </Highlight>
    </div>
  </section>;
}
