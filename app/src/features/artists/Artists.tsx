import AliceSearchArtwork from "../../components/AliceSearchArtwork";
import CardRarityControls from "../../components/filters/CardRarityControls";
import { applyRarity, DEFAULT_RARITY_CONTROLS, RARITY_SORT_LABELS } from "../cards/rarities";
import CardQueryInput from "../../components/CardQueryInput";
import { searchCardPrintings } from "../cards/filters";
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { matchesArtistSearch, artistDirectory, artistPagePath, artistPageMetadata, buildArtistGalleries, type ArtistIdentity, type ArtistCard } from '@gatcg/shared';
import CardArtTile from '../../components/CardArtTile';
import DisclosureChevron from '../../components/DisclosureChevron';
import ArtistAccountIcon from './ArtistAccountIcon';
import { artistSharePreview } from './artistSharePreview';
import PageLayout from '../../components/layout/PageLayout';
import Button from '../../components/ui/Button';
import PageHeader from '../../components/ui/PageHeader';
import { useCardStatsData } from '../archetypes/data';
import { usePublishedDataStatus } from '../../lib/sync/usePublishedData';
import { useCardCatalog } from '../cards/useCardCatalog';
import { useSyncProgress } from '../../lib/sync/SyncProvider';
import { syncCards } from '../../lib/sync/cards';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

function artworkCounts(cards: number, printings: number) {
  return `${cards} ${cards === 1 ? 'card' : 'cards'} · ${printings} ${printings === 1 ? 'printing' : 'printings'}`;
}

const accountPlatforms = [...new Set(artistDirectory.flatMap(artist => artist.links.map(link => link.platform)))].sort((a, b) => a === 'X' ? -1 : b === 'X' ? 1 : a.localeCompare(b));

const linkClass = 'inline-flex min-h-12 items-center rounded-lg px-3 text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue';

function ArtistName({ artist, name = artist.name }: { artist: ArtistIdentity; name?: string }) {
  const reading = artist.pronunciation;
  const start = reading ? name.indexOf(reading.nativeText) : -1;
  if (!reading || start < 0) return <>{name}</>;
  return <>{name.slice(0, start)}<ruby className="[ruby-position:over]">{reading.nativeText}<rp> (</rp><rt lang={reading.lang} className="text-[0.6em] font-normal tracking-normal text-ctp-subtext1">{reading.text}</rt><rp>)</rp></ruby>{name.slice(start + reading.nativeText.length)}</>;
}

function ArtistPortrait({ artist, large = false }: { artist: ArtistIdentity; large?: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string>();
  const src = artist.portrait?.src;
  const initials = artist.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase();
  return <span aria-hidden="true" className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-ctp-surface1 bg-ctp-surface0 font-semibold text-ctp-lavender ${large ? 'h-20 w-20 text-2xl' : 'h-14 w-14 text-lg'}`}>
    {initials}
    {src && failedSrc !== src && <img src={src} alt="" width={large ? 80 : 56} height={large ? 80 : 56} loading={large ? 'eager' : 'lazy'} decoding="async" style={{ objectPosition: artist.portrait?.position, scale: artist.portrait?.scale }} onError={() => setFailedSrc(src)} className={`absolute inset-0 h-full w-full bg-ctp-surface0 ${artist.portrait?.fit === 'contain' ? 'object-contain p-2' : artist.portrait?.framing === 'card-art' ? 'object-cover object-top origin-top scale-200 -translate-y-1/4' : 'object-cover'}`} />}
  </span>;
}

function ArtistArtwork({ entry }: { entry: ArtistCard }) {
  const [selected, setSelected] = useState(entry.editions[0].uuid);
  const edition = entry.editions.find(candidate => candidate.uuid === selected) ?? entry.editions[0];
  return <article className="min-w-0 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-2">
    <Link to={`/cards/${entry.card.slug}?edition=${encodeURIComponent(edition.uuid)}`} className="block rounded focus-visible:outline-2 focus-visible:outline-ctp-blue">
      <CardArtTile card={entry.card} name={entry.card.name} editionUuid={edition.uuid} />
      <h3 className="flex min-h-12 items-center break-words px-1 py-2 text-sm font-medium">{entry.card.name}</h3>
    </Link>
    {entry.editions.length > 1 ? <label className="block px-1 text-xs text-ctp-subtext1">Printing
      <select aria-label={`${entry.card.name} printing`} value={edition.uuid} onChange={event => setSelected(event.target.value)} className="mt-1 min-h-12 w-full min-w-0 rounded border border-ctp-surface1 bg-ctp-base px-2 text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue">
        {entry.editions.map((printing, index) => <option key={printing.uuid} value={printing.uuid}>{printing.set.name} #{printing.collector_number} · Printing {index + 1}</option>)}
      </select>
      <span className="mt-2 block break-words">{edition.set.name} #{edition.collector_number}</span>
    </label> : <p className="break-words px-1 pb-2 text-xs text-ctp-subtext1">{edition.set.name} #{edition.collector_number}</p>}
  </article>;
}

export default function Artists() {
  const { slug } = useParams<{ slug: string }>();
  const location = useLocation();
  const cards = useCardCatalog();
  const popularity = useCardStatsData();
  const popularityStatus = usePublishedDataStatus('analysis-cards', '/data/analysis/cards.json');
  const progress = useSyncProgress();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState(false);
  const [retrySucceeded, setRetrySucceeded] = useState(false);
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const requestedAccount = params.get('account') ?? '';
  const account = ['any', 'none', ...accountPlatforms].includes(requestedAccount) ? requestedAccount : '';
  function setAccount(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('account', value);
    else next.delete('account');
    setParams(next, { replace: true });
  }
  const galleries = useMemo(() => buildArtistGalleries(cards, popularity?.cards), [cards, popularity]);
  const artist = galleries.find(candidate => (candidate.slug === slug || candidate.slugAliases?.includes(slug ?? '')));
  const identity = artist ?? artistDirectory.find(candidate => (candidate.slug === slug || candidate.slugAliases?.includes(slug ?? '')));
  const studio = artistDirectory.find(candidate => candidate.id === identity?.studioId);
  const studioArtists = artistDirectory.filter(candidate => identity && candidate.studioId === identity.id);
  const cardSearch = query;
  function setSearch(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('q', value);
    else next.delete('q');
    setParams(next, { replace: true });
  }
  const metadata = artistPageMetadata(identity, artist);
  useDocumentTitle(slug && !identity ? 'Artist not found' : metadata.title, metadata.description, identity || !slug ? metadata.path : undefined, identity || !slug ? artistSharePreview(identity) : undefined);
  useEffect(() => {
    if (!slug || identity) return;
    const robots = document.createElement('meta');
    robots.name = 'robots'; robots.content = 'noindex';
    document.head.appendChild(robots);
    return () => robots.remove();
  }, [slug, identity]);
  const loading = !cards.length && (retrying || progress.phase === 'idle' || progress.phase === 'syncing');
  const failed = retryError || (!retrySucceeded && progress.phase === 'error');
  async function retry() {
    setRetrying(true);
    setRetryError(false);
    try { await syncCards(); setRetrySucceeded(true); } catch { setRetryError(true); } finally { setRetrying(false); }
  }
  const visibleArtists = galleries.filter(candidate => matchesArtistSearch(candidate, query) && (
    !account || (account === 'any' ? candidate.links.length > 0
      : account === 'none' ? candidate.links.length === 0
        : candidate.links.some(link => link.platform === account))
  ));
  const [rarityControls, setRarityControls] = useState(DEFAULT_RARITY_CONTROLS);
  const visibleCards = applyRarity(artist?.cards.flatMap(entry => {
    const editions = searchCardPrintings(entry.card, cardSearch).filter(edition => entry.editions.some(printing => printing.uuid === edition.uuid) && (!rarityControls.rarity || String(edition.rarity) === rarityControls.rarity));
    return editions.length ? [{ ...entry, editions }] : [];
  }) ?? [], entry => entry.editions.map(edition => edition.rarity), rarityControls);
  if (identity && slug !== identity.slug) {
    return <Navigate replace to={`${artistPagePath(identity)}${location.search}${location.hash}`} />;
  }
  return <PageLayout width="full">
    <div className="flex min-w-0 flex-wrap items-center gap-4">{slug && identity && <ArtistPortrait key={identity.id} artist={identity} large />}<div className="min-w-0 [&_h1]:break-words"><PageHeader title={slug ? identity ? <ArtistName artist={identity} /> : (loading ? 'Artist' : 'Artist not found') : 'Grand Archive artists'} /></div></div>
    {loading && <p role="status" className="mt-4 text-ctp-subtext1">Loading artist artwork…</p>}
    {failed && !retrying && <div role="alert" className="mt-4 flex flex-wrap items-center gap-3"><p>Card artwork could not be refreshed.</p><Button onClick={() => void retry()}>Retry</Button></div>}
    {slug ? <>
      {identity && <p className="mt-4 max-w-3xl text-ctp-subtext1">{metadata.description}</p>}
      {identity && identity.links.length > 0 && <nav aria-label={`${identity.name} official accounts`} className="mt-4 flex flex-wrap gap-2">{identity.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className={`${linkClass} max-w-full gap-2 border border-ctp-surface1 py-2`}><ArtistAccountIcon platform={link.platform} /><span className="min-w-0 break-words">{link.platform} · {link.label}</span><span aria-hidden="true" className="shrink-0">↗</span></a>)}</nav>}
      {studio && <p className="mt-4 text-sm text-ctp-subtext1">Credited with <Link className={linkClass} to={`/artists/${encodeURIComponent(studio.slug)}`}>{studio.name}</Link></p>}
      {studioArtists.length > 0 && <section aria-labelledby="studio-artists-heading" className="mt-6">
        <h2 id="studio-artists-heading" className="text-xl font-semibold">Studio artists</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{studioArtists.map(member => {
          const gallery = galleries.find(candidate => candidate.id === member.id);
          const name = member.name.replace(/^DragonArt\s+/i, '');
          return <Link key={member.id} to={`/artists/${encodeURIComponent(member.slug)}`} className="flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3 hover:border-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">
            <ArtistPortrait artist={member} /><div className="min-w-0"><h3 className="break-words font-semibold"><ArtistName artist={member} name={name} /></h3>{gallery && <p className="mt-1 text-sm text-ctp-subtext1">{artworkCounts(gallery.cards.length, gallery.printingCount)}</p>}</div>
          </Link>;
        })}</div>
      </section>}
      {artist && <>
        <p className="mt-4 text-ctp-subtext1">{artworkCounts(artist.cards.length, artist.printingCount)}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ctp-subtext1"><p role="status">{rarityControls.sort ? RARITY_SORT_LABELS[rarityControls.sort] : popularity ? 'Most played first' : popularityStatus.phase === 'error' ? 'Popularity unavailable · Name A–Z' : 'Loading popularity…'}</p>{!popularity && popularityStatus.phase === 'error' && <Button onClick={popularityStatus.retry}>Retry popularity</Button>}</div>
        <label className="mt-5 block max-w-lg text-sm">Search cards<CardQueryInput type="search" value={cardSearch} onChange={event => setSearch(event.target.value)} className="mt-2 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue" /></label><CardRarityControls value={rarityControls} onChange={setRarityControls} />
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">{visibleCards.map(entry => <ArtistArtwork key={entry.card.uuid} entry={entry} />)}</div>
        {!visibleCards.length && <p role="status" className="mt-6">No cards match your search.</p>}
      </>}
      {!loading && !artist && <p className="mt-5 text-ctp-subtext1">{identity ? 'No credited artwork is available in the current catalog.' : 'This artist is not in the current catalog.'} <Link className={linkClass} to="/artists">Browse artists</Link></p>}
    </> : <>
      <p className="mt-3 text-ctp-subtext1">Browse Grand Archive artists and studios, explore their credited card artwork, and find official accounts.</p>
      <label className="mt-5 block max-w-lg text-sm">Search artists<AliceSearchArtwork reserveSpace><input type="search" value={query} onChange={event => setSearch(event.target.value)} className="min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue" /></AliceSearchArtwork></label>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="block w-full text-sm sm:w-64">Official account
          <span className="relative mt-2 block">
            <select value={account} onChange={event => setAccount(event.target.value)} className="min-h-12 w-full appearance-none rounded-lg border border-ctp-surface1 bg-ctp-mantle pl-3 pr-10 focus-visible:outline-2 focus-visible:outline-ctp-blue">
              <option value="">All artists</option>
              <option value="any">Any account</option>
              <option value="none">No listed accounts</option>
              {accountPlatforms.map(platform => <option key={platform} value={platform}>{platform === 'X' ? 'Twitter / X' : platform}</option>)}
            </select>
            <DisclosureChevron className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </span>
        </label>
        {(query || account) && <Button onClick={() => {
          const next = new URLSearchParams(params);
          next.delete('q');
          next.delete('account');
          setParams(next, { replace: true });
        }}>Clear filters</Button>}
      </div>
      {galleries.length > 0 && <p role="status" className="mt-4 text-sm text-ctp-subtext1">{visibleArtists.length} {visibleArtists.length === 1 ? 'artist' : 'artists'}</p>}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{visibleArtists.map(candidate => <Link key={candidate.id} to={`/artists/${encodeURIComponent(candidate.slug)}`} className="min-w-0 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3 hover:border-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">
        <div className="mb-3 flex min-w-0 items-center gap-3"><ArtistPortrait artist={candidate} /><div className="min-w-0"><h2 className="break-words text-lg font-semibold"><ArtistName artist={candidate} /></h2>{candidate.kind === 'studio' && <p className="mt-1 text-xs text-ctp-subtext1">Studio</p>}<p className="mt-1 text-sm text-ctp-subtext1">{artworkCounts(candidate.cards.length, candidate.printingCount)}</p></div></div>
        <div className="grid grid-cols-3 gap-2">{candidate.cards.slice(0, 3).map(entry => <div key={entry.card.uuid} className="min-w-0"><CardArtTile card={entry.card} name={entry.card.name} editionUuid={entry.editions[0].uuid} artworkOnly /><p className="mt-1 break-words text-xs text-ctp-subtext1">{entry.card.name}</p></div>)}</div>

      </Link>)}</div>
      {!loading && !visibleArtists.length && <p role="status" className="mt-6">{galleries.length ? 'No artists match your search.' : 'No credited artwork is available.'}</p>}
    </>}
  </PageLayout>;
}
