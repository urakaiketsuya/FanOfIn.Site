import type { CardEdition } from "@gatcg/shared";
import { Link } from "react-router-dom";
import CardImage from "../../../components/CardImage";
import DisclosureChevron from "../../../components/DisclosureChevron";
import { type Distribution, promoFor } from "./distributionLookup";

function sourceLabel(url: string) {
  const { hostname, pathname, hash } = new URL(url);
  if (pathname.endsWith(".pdf")) return "Official PDF" + (hash ? " · p. " + hash.slice(6) : "");
  if (hostname === "x.com") return "Official announcement";
  if (hostname === "api.gatcg.com") return "Official artwork";
  if (hostname === "seller.tcgplayer.com") return "TCGplayer offer";
  if (hostname === "www.anime-expo.org") return "Anime Expo dates";
  return "Official article";
}

export default function PromoDetails({ edition }: { edition: CardEdition }) {
  const promo = promoFor(edition);
  if (!promo) return null;
  const { history, variants, printed } = promo;
  return <section aria-label="Promo distribution" className="mt-3 rounded-xl border border-ctp-surface1 bg-ctp-base/60 px-3 pt-3 text-sm">
    <DistributionDetails distribution={history[0]} />
    {history.length > 1 && <details className="group border-t border-ctp-surface1">
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between text-ctp-blue focus-visible:outline-2">
        More events ({history.length - 1}) <DisclosureChevron className="group-open:rotate-180" />
      </summary>
      {history.slice(1).map(item => <DistributionDetails key={item.sources[0] + item.availability} distribution={item} />)}
    </details>}
    {printed && <p className="mt-2 text-xs">Artwork #{printed} · Index #{edition.collector_number}</p>}
    {variants.length > 0 && <ul aria-label="Printing variants" className="mt-3 grid grid-cols-2 gap-2">
      {variants.map(variant => <li key={variant.uuid} className="text-xs">
        {variant.image && <CardImage image={variant.image} alt={variant.description} className="mb-1 aspect-[5/7] w-full rounded object-cover" />}
        {variant.description}
      </li>)}
    </ul>}
    <div className="flex flex-wrap gap-x-3 text-xs font-semibold text-ctp-blue">
      <a href={"https://index.gatcg.com/edition/" + edition.slug} target="_blank" rel="noreferrer" className="inline-flex min-h-control items-center hover:underline focus-visible:outline-2">Official Index ↗</a>
      <Link to={"/cards/promos?set=" + edition.set.prefix} className="inline-flex min-h-control items-center hover:underline focus-visible:outline-2">{edition.set.prefix} promos</Link>
    </div>
  </section>;
}

function DistributionDetails({ distribution }: { distribution: Distribution }) {
  return <div>
    <h2 className="font-semibold text-ctp-text">{distribution.method}</h2>
    <p className="mt-1 text-ctp-subtext1">{distribution.eligibility}</p>
    {distribution.availability && <p className="mt-2 text-xs text-ctp-subtext1">{distribution.dateLabel} · {distribution.availability}</p>}
    <div className="flex flex-wrap gap-x-3 text-xs font-semibold text-ctp-blue">
      {distribution.sources.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer"
        className="inline-flex min-h-control items-center hover:underline focus-visible:outline-2">
        {index > 0 && sourceLabel(url) === "Official article" ? "Related article" : sourceLabel(url)} ↗
      </a>)}
    </div>
  </div>;
}
