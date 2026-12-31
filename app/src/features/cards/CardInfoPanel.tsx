import RateBar from "../../components/RateBar";
import { cardLegalityStatus } from "@gatcg/shared";
import type { Card, CardQuantityBucket, CardStat } from "@gatcg/shared";
import { Link } from "react-router-dom";
import ChampionMessage from "../../components/ChampionMessage";
import CardArtTile from "../../components/CardArtTile";
import Section from "../../components/ui/Section";

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="min-w-0 break-words rounded-xl bg-ctp-base/60 p-3"><p className="text-xs text-ctp-subtext0">{label}</p><p className="mt-1 text-xl font-semibold text-ctp-text">{value}</p></div>;
}

export function CardTournamentResults({ cardStat, metaShare, loading = false }: {
  loading?: boolean; cardStat?: CardStat; metaShare: number | null;
}) {
  return <Section className="mt-2" heading="dense" title="Tournament results">
    {loading ? <p role="status" className="mt-2 text-sm text-ctp-subtext0">Loading tournament stats…</p> : cardStat ? (
      <div className="grid gap-4 sm:grid-cols-2">
        <RateBar label="Adjusted win rate" rate={cardStat.adjustedWinRate} detail={`${cardStat.eventCount.toLocaleString()} events`} />
        <RateBar label="Tournament inclusion" rate={metaShare} accent="bg-ctp-blue" detail={`${cardStat.deckCount.toLocaleString()} recorded lists`} />
      </div>
    ) : <p className="mt-2 text-sm text-ctp-subtext0">No recorded tournament stats.</p>}
  </Section>;
}

export default function CardInfoPanel({ card, communityShare, resolveReference }: {
  card: Card; communityShare?: number; resolveReference: (reference: { slug: string; name: string }) => Card | undefined;
}) {
  const references = card.references ?? [];
  const referencedBy = card.referenced_by ?? [];
  const namedReference = references.find(reference =>
    reference.direction === "TO" && reference.kind === "REFERENCE" && card.effect?.includes(reference.name));
  const namedCard = namedReference && resolveReference(namedReference);
  return <>
    {communityShare !== undefined && <Section className="mt-3" heading="dense" title="Community usage"><Metric label="Community inclusion" value={`${(communityShare * 100).toFixed(1)}%`} /></Section>}
    <Section className="mt-3" heading="dense" title="Legality"><div className="mt-1 flex flex-wrap gap-2 text-sm">{(["STANDARD", "PANTHEON"] as const).map((format) => { const limit = card.legality?.[format]?.limit; const status = cardLegalityStatus(card, format); const effectiveLimit = limit ?? (format === "PANTHEON" ? 1 : 4); return <span key={format} className="text-ctp-subtext1">{format}: {status === "banned" ? <span className="text-ctp-red">Banned</span> : status === "unavailable" ? <span>Unavailable</span> : status === "unverified" ? <span className="text-ctp-yellow">Legality unverified</span> : <>Legal · Max {effectiveLimit}</>}</span>; })}</div></Section>
    {[{ title: "References", cards: references }, { title: "Referenced by", cards: referencedBy }].filter(group => group.cards.length > 0).map(group => <Section key={group.title} className="mt-3" heading="dense" title={group.title}>
      <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">{group.cards.map(reference => <Link key={reference.slug} to={`/cards/${reference.slug}`} className="min-w-0 rounded-lg text-sm text-ctp-blue hover:underline focus-visible:outline-2">
        <CardArtTile card={resolveReference(reference)} name={reference.name} />
        <span className="mt-1 block break-words">{reference.name}</span>
      </Link>)}</div>
      {group.title === "References" && namedReference && namedCard && <ChampionMessage speaker="Diao Chan" className="mt-3" action={{
        label: `View ${namedReference.name}`,
        to: `/cards/${encodeURIComponent(namedCard.slug)}`,
      }}>
        This effect names {namedReference.name}.
      </ChampionMessage>}
    </Section>)}
  </>;
}

/** Inclusion and copies have different denominators: these buckets only contain lists playing the card. */
export function CardCopyDistribution({ buckets }: { buckets: Pick<CardQuantityBucket, 'quantity' | 'deckCount'>[] }) {
  const total = buckets.reduce((sum, bucket) => sum + bucket.deckCount, 0);
  return <Section className="mt-3" heading="dense" title="Copies played">
    {total > 0 ? <>
      <p className="sr-only">{total.toLocaleString()} recorded {total === 1 ? 'list' : 'lists'} playing this card · Main + Material</p>
      <div className="mt-3 space-y-3">{[...buckets].sort((a, b) => a.quantity - b.quantity).map(bucket => {
        return <RateBar key={bucket.quantity} label={`${bucket.quantity} ${bucket.quantity === 1 ? "copy" : "copies"}`}
          rate={bucket.deckCount / total} detail={`${bucket.deckCount} of ${total} lists`} />;
      })}</div>
    </> : <p className="mt-2 text-sm text-ctp-subtext0">Copy distribution unavailable.</p>}
  </Section>;
}
