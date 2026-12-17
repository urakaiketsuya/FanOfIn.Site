import { Link } from "react-router-dom";
import type { Card } from "@gatcg/shared";
import DiscordIcon from "../../../components/DiscordIcon";
import { DISCORD_INVITE_URL } from "../../../lib/communityLinks";
import CardArtTile from "../../../components/CardArtTile";
import PageLayout from "../../../components/layout/PageLayout";
import PageHeader from "../../../components/ui/PageHeader";
import { useDocumentTitle } from "../../../lib/useDocumentTitle";
import { useCardsByNames } from "../../events/useCardsByNames";
import {
  bannedCard, bulkBin, constructionRules, exampleDeckGroups, restrictedCard, watchlist,
} from "./bulkBin";

const textLink = "inline-flex min-h-12 items-center rounded text-ctp-blue underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue";
const surface = "rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4";
const heading = "text-xl font-semibold text-ctp-text";
const cardNames = [
  bulkBin.cover,
  bannedCard,
  restrictedCard,
  ...watchlist,
  ...exampleDeckGroups.flatMap(group => group.decks.map(deck => deck.champion)),
];

function FormatCardArt({ name, card }: { name: string; card: Card | undefined }) {
  const art = <><CardArtTile name={name} card={card} artworkOnly /><span className="mt-2 block text-sm text-ctp-text">{name}</span></>;
  return card
    ? <Link to={`/cards/${card.slug}`} className="block rounded hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">{art}</Link>
    : <div>{art}</div>;
}

export function CommunityIndex() {
  useDocumentTitle("Community", "Explore fan-made formats for Grand Archive.");
  const cards = useCardsByNames([bulkBin.cover]);
  return (
    <PageLayout width="wide">
      <PageHeader title="Community" />
      <section aria-labelledby="fan-formats">
        <h2 id="fan-formats" className={heading}>Fan Formats</h2>
        <article className={`mt-4 grid max-w-2xl gap-4 sm:grid-cols-[10rem_1fr] ${surface}`}>
          <div className="w-full max-w-40"><FormatCardArt name={bulkBin.cover} card={cards.get(bulkBin.cover)} /></div>
          <div>
            <h3 className="text-lg font-semibold"><Link to={bulkBin.path} className={textLink}>{bulkBin.name}</Link></h3>
            <p className="text-sm leading-6 text-ctp-subtext1">{bulkBin.description}</p>
          </div>
        </article>
      </section>
      <a href={DISCORD_INVITE_URL} target="_blank" rel="noopener noreferrer" aria-label="Join Discord (opens in a new tab)" className={`mt-4 gap-2 ${textLink}`}>
        <DiscordIcon />Join Discord
      </a>
    </PageLayout>
  );
}

export function BulkBinGuide() {
  useDocumentTitle(bulkBin.name, bulkBin.description);
  const cards = useCardsByNames(cardNames);
  return (
    <PageLayout width="wide">
      <div className={`mb-8 grid gap-4 sm:grid-cols-[10rem_1fr] sm:items-center ${surface}`}>
        <div className="w-full max-w-40"><FormatCardArt name={bulkBin.cover} card={cards.get(bulkBin.cover)} /></div>
        <PageHeader
          title={bulkBin.name}
          description={bulkBin.description}
          spacing="contained"
          actions={<a href="#example-decks" className={textLink}>Browse example decks</a>}
        />
      </div>

      <div className="space-y-8">
        <section aria-labelledby="construction">
          <h2 id="construction" className={heading}>Deck construction</h2>
          <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {constructionRules.map(([label, rule]) => (
              <div key={label} className={surface}>
                <dt className="text-sm text-ctp-subtext1">{label}</dt>
                <dd className="mt-1 font-medium text-ctp-text">{rule}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-ctp-subtext1">A card qualifies if any of its printings meets the format’s eligibility rules.</p>
        </section>

        <section aria-labelledby="banned-restricted">
          <h2 id="banned-restricted" className={heading}>Banned &amp; Restricted</h2>
          <p className="text-sm text-ctp-subtext1">The current Standard Banned &amp; Restricted list also applies.</p>
          <Link to="/cards/banlist" className={textLink}>View the Standard banlist</Link>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className={surface}>
              <div className="max-w-40"><FormatCardArt name={bannedCard} card={cards.get(bannedCard)} /></div>
              <p className="mt-2 text-sm text-ctp-subtext1">Banned</p>
            </div>
            <div className={surface}>
              <div className="max-w-40"><FormatCardArt name={restrictedCard} card={cards.get(restrictedCard)} /></div>
              <p className="mt-2 text-sm text-ctp-subtext1">May generate Cosmic Bolt cards only up to level 3.</p>
            </div>
          </div>
          <a href={bulkBin.source} className={`mt-2 ${textLink}`}>Printable Polaris, Sparkling Cauldron in the source guide</a>
        </section>

        <section aria-labelledby="watchlist">
          <h2 id="watchlist" className={heading}>Watchlist</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {watchlist.map(name => <li key={name}><FormatCardArt name={name} card={cards.get(name)} /></li>)}
          </ul>
        </section>

        <section aria-labelledby="example-decks">
          <h2 id="example-decks" tabIndex={-1} className={`scroll-mt-36 ${heading}`}>Example decks</h2>
          <div className="mt-3 space-y-5">
            {exampleDeckGroups.map(({ element, decks }) => (
              <div key={element}>
                <h3 className="font-semibold text-ctp-text">{element}</h3>
                <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {decks.map(deck => (
                    <li key={deck.url} className={`grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 ${surface}`}>
                      <FormatCardArt name={deck.champion} card={cards.get(deck.champion)} />
                      <a href={deck.url} className={textLink}>{deck.title}</a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
        <footer><a href={bulkBin.source} className={textLink}>Original Bulk Bin rules and decklists</a></footer>
      </div>
    </PageLayout>
  );
}
