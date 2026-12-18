import Button from '../../components/ui/Button';
import ArtTagIcon from '../cards/ArtTagIcon';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PublishedSourceStatus from '../../components/PublishedSourceStatus';
import { useSyncProgress } from '../../lib/sync/SyncProvider';
import { useArtTagImages, useCardTags } from '../cards/cardTags';
import { tagGalleryUrl } from '../cards/tagUi';
import { Bar } from '../events/EventReportVisuals';
import { useCardsByNames } from '../events/useCardsByNames';
import { playerArtTags, type CardUsage } from './artTagReport';

export default function PlayerArtTags({ rows }: { rows: CardUsage[] }) {
  const [expanded, setExpanded] = useState(false);
  const { lookup, status } = useCardTags();
  const images = useArtTagImages(lookup);
  const cards = useCardsByNames(rows.map(row => row.name));
  const { phase } = useSyncProgress();
  const result = useMemo(() => lookup && playerArtTags(rows, cards, lookup), [rows, cards, lookup]);
  return <section aria-label="Most used art tags" className="space-y-2">
    <h3 className="text-lg font-semibold">Most used art tags</h3>
    <p className="text-sm text-ctp-subtext1">Estimated from community tags · Omnidex omits editions</p>
    <PublishedSourceStatus label="Art tags" status={status} hasData={!!lookup} />
    {result && (!cards.size && phase !== 'done'
      ? <p role="status">{phase === 'error' ? 'Card catalog unavailable.' : 'Loading cards…'}</p>
      : !result.tagged ? <p>No art tags found for these cards.</p> : <>
        <p className="text-sm">{result.tagged} of {result.total} card copies tagged</p>
        <ol className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {result.ranked.slice(0, expanded ? undefined : 6).map(([tag, count]) => <li key={tag} className="min-w-0">
            <Link to={tagGalleryUrl(tag)} className="block min-h-12 space-y-1 rounded py-2 focus-visible:outline-2 focus-visible:outline-ctp-blue">
              <span className="flex items-center justify-between gap-2 text-sm">
                <ArtTagIcon tag={tag} image={images.get(tag)} />
                <span className="break-words min-w-0 flex-1 font-medium text-ctp-blue">{tag}</span>
                <span className="shrink-0">{count} {count === 1 ? 'copy' : 'copies'}</span>
              </span>
              <Bar value={100 * count / result.tagged} label={`${tag} share of tagged copies`} blue />
            </Link>
          </li>)}
        </ol>
        {result.ranked.length > 6 && <Button aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? 'Show fewer tags' : `Show all ${result.ranked.length} tags`}
        </Button>}
      </>)}
  </section>;
}
