import { previewCardImage } from "../../lib/previewCards";
import DisclosureChevron from "../../components/DisclosureChevron";
import { artistForCredit, populationLabels } from "@gatcg/shared";
import type { Card, CardEdition } from "@gatcg/shared";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import CardImage from "../../components/CardImage";
import ClassIcon from "../../components/ClassIcon";
import CostIcon from "../../components/CostIcon";
import ElementIcon from "../../components/ElementIcon";
import HistoryChart from "../../components/HistoryChart";
import TypeIcon from "../../components/TypeIcon";
import Panel from "../../components/ui/Panel";
import { typeIconKey } from "../../lib/cardTypeIcon";
import type { PriceRow } from "../../lib/db";
import { formatUsd } from "../../lib/format";
import { alternateFacesForEdition } from "../../lib/cardFaces";

interface PriceSeries {
  label: string;
  dated: { date: string; value: number }[];
}

const badgeClass = "flex min-h-12 items-center gap-1 rounded-full border border-ctp-surface1 bg-ctp-surface0 px-2 py-0.5 text-xs text-ctp-subtext1";

function Badge({ children, to }: { children: ReactNode; to: string }) {
  return <Link to={to} className={`${badgeClass} hover:border-ctp-blue hover:text-ctp-blue`}>{children}</Link>;
}

function Stat({ label, value, icon }: { label: string; value: number | string | null; icon?: ReactNode }) {
  if (value === null) return null;
  return <div className="min-w-20 border-l border-ctp-surface2 pl-3 first:border-l-0 first:pl-0"><div className="flex items-center gap-1 text-xs text-ctp-subtext0">{icon}{label}</div><div className="mt-1 text-lg font-semibold leading-none text-ctp-text">{value}</div></div>;
}

function PrintingPopulation({ edition }: { edition: CardEdition }) {
  const labels = populationLabels(edition);
  return (
    <span className="mt-2 block border-t border-ctp-surface1 pt-2 text-xs text-ctp-subtext1">
      <span className="block font-medium">Population</span>
      {labels.length ? labels.map(label => (
        <span key={label} className="block tabular-nums text-ctp-text">{label}</span>
      )) : "Unavailable"}
    </span>
  );
}

export default function CardHero({ card, edition, editionIndex, editionsExpanded, price, priceSeries, rarityLabel, onEditionChange, onEditionsExpandedChange }: { card: Card; edition?: CardEdition; editionIndex: number; editionsExpanded: boolean; price?: PriceRow; priceSeries: PriceSeries | null; rarityLabel: (rarity: number) => string; onEditionChange: (index: number) => void; onEditionsExpandedChange: (expanded: boolean) => void }) {
  const [faceIndex, setFaceIndex] = useState(0);
  const alternateFaces = alternateFacesForEdition(edition);
  const alternateFace = faceIndex > 0 ? alternateFaces[faceIndex - 1] : undefined;
  useEffect(() => setFaceIndex(0), [editionIndex]);
  const faceName = alternateFace?.name ?? card.name;
  const faceImage = alternateFace?.edition.image ?? edition?.image;
  const faceEffect = alternateFace?.effect ?? card.effect;
  const faceFlavor = alternateFace?.flavor ?? card.flavor;
  const faceStats = alternateFace ?? card;
  const identityLabels = new Set([...faceStats.classes, ...faceStats.types, ...faceStats.elements]);
  const additionalSubtypes = [...new Set(faceStats.subtypes)].filter(value => !identityLabels.has(value));
  return <Panel padding="lg" className="identity-surface mt-4 overflow-hidden"><div className="grid grid-cols-1 gap-6 md:grid-cols-[280px_1fr]">
    <div className="mx-auto w-full max-w-[280px] md:mx-0">{faceImage ? <CardImage image={faceImage} alt={`${faceName}${alternateFace ? " reverse face" : ""}`} className="aspect-[5/7] w-full rounded-xl border border-ctp-surface2 object-cover shadow-xl shadow-black/30" /> : previewCardImage(card) ? <img src={previewCardImage(card)} alt={faceName} className="w-full rounded-xl" /> : <div className="flex aspect-[5/7] items-center justify-center rounded-lg border border-ctp-surface1 bg-ctp-mantle px-4 text-center text-ctp-subtext0">{faceName} · Image unavailable</div>}
      {alternateFaces.length > 0 && <div className="mt-3 rounded-xl border border-ctp-surface1 bg-ctp-base p-1" role="group" aria-label="Card face"><div className={`grid gap-1 ${alternateFaces.length === 1 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3"}`}><button type="button" aria-pressed={faceIndex === 0} onClick={() => setFaceIndex(0)} className={`min-h-12 rounded-lg px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/40 ${faceIndex === 0 ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1 hover:bg-ctp-surface0"}`}>Front</button>{alternateFaces.map((face, index) => <button key={face.uuid} type="button" aria-pressed={faceIndex === index + 1} onClick={() => setFaceIndex(index + 1)} className={`min-h-12 rounded-lg px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/40 ${faceIndex === index + 1 ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1 hover:bg-ctp-surface0"}`}>{alternateFaces.length === 1 ? "Back" : `Face ${index + 2}`}</button>)}</div><p className="px-2 pb-1 pt-2 text-center text-xs text-ctp-subtext0">{faceIndex === 0 ? card.name : alternateFace?.name}</p></div>}
      {edition && <div className="mt-3 rounded-lg border border-ctp-surface1 bg-ctp-base/55 p-3"><p className="text-xs text-ctp-subtext1">Selected printing</p><p className="mt-1 text-sm font-medium">{edition.set.name}</p><p className="mt-1 text-xs text-ctp-subtext1">#{edition.collector_number} · {rarityLabel(edition.rarity)}</p><PrintingPopulation edition={edition} /></div>}
      {card.editions.length > 1 && <div className="mt-3"><button type="button" onClick={() => onEditionsExpandedChange(!editionsExpanded)} aria-expanded={editionsExpanded} className="flex min-h-12 w-full items-center justify-between text-xs font-semibold uppercase tracking-wide text-ctp-subtext0 hover:text-ctp-text"><span>Editions ({card.editions.length})</span><DisclosureChevron className={editionsExpanded ? "rotate-180" : ""} /></button>{editionsExpanded && <div className="mt-2 grid grid-cols-2 gap-2">{card.editions.map((candidate, index) => <button key={candidate.uuid} type="button" onClick={() => onEditionChange(index)} aria-pressed={index === editionIndex} className={`rounded-md border p-1 text-left ${index === editionIndex ? "border-ctp-blue" : "border-ctp-surface1"}`}><CardImage image={candidate.image} alt={`${card.name} – ${candidate.set.name}`} className="aspect-[5/7] w-full rounded object-cover" /><p className="mt-1 break-words text-xs text-ctp-subtext1">{candidate.set.name}</p><p className="mt-1 break-words text-xs text-ctp-subtext0">#{candidate.collector_number} · {rarityLabel(candidate.rarity)}</p><PrintingPopulation edition={candidate} /></button>)}</div>}</div>}
    </div>
    <div className="min-w-0"><h1 className="text-3xl font-bold tracking-tight text-ctp-text sm:text-4xl">{faceName}</h1>{alternateFace && <p className="mt-1 text-xs font-medium uppercase tracking-wide text-ctp-blue">Reverse face of {card.name}</p>}{edition?.illustrator && <p className="mt-1 text-sm text-ctp-subtext0">Illustrated by <Link to={`/artists/${encodeURIComponent(artistForCredit(edition.illustrator).slug)}`} className="inline-flex min-h-12 items-center font-medium text-ctp-blue hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/40">{edition.illustrator}</Link></p>}<div className="mt-2 flex flex-wrap gap-1.5">{faceStats.classes.map((value) => <Badge key={value} to={`/cards?class=${encodeURIComponent(value)}`}><ClassIcon cardClass={value} size={14} />{value}</Badge>)}{faceStats.types.map((value) => <Badge key={value} to={`/cards?type=${encodeURIComponent(value)}`}><TypeIcon type={typeIconKey(value, faceStats.types)} size={14} />{value}</Badge>)}{faceStats.elements.map((value) => <Badge key={value} to={`/cards?element=${encodeURIComponent(value)}`}><ElementIcon element={value} size={14} />{value}</Badge>)}{additionalSubtypes.map((value) => <Badge key={value} to={`/cards?subtype=${encodeURIComponent(value)}`}>{value}</Badge>)}</div>
      <div className="mt-5 flex flex-wrap gap-x-4 gap-y-3 border-y border-ctp-surface1 py-4"><Stat label="Memory" value={faceStats.cost_memory} icon={<CostIcon kind="memory" size={12} />} /><Stat label="Reserve" value={faceStats.cost_reserve} icon={<CostIcon kind="reserve" size={12} />} /><Stat label="Level" value={faceStats.level} /><Stat label="Power" value={faceStats.power} /><Stat label="Life" value={faceStats.life} /><Stat label="Durability" value={faceStats.durability} /></div>
      {faceEffect && <div className="mt-5 rounded-xl bg-ctp-base/55 p-4 text-sm leading-relaxed text-ctp-text"><p className="whitespace-pre-wrap">{faceEffect.replace(/\*\*/g, "")}</p></div>}{faceFlavor && <p className="mt-3 text-sm italic text-ctp-subtext0">{faceFlavor}</p>}
      {price && <details className="group mt-3 border-t border-ctp-surface1">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm text-ctp-subtext1 focus-visible:outline-2">
          <span>Edition prices</span>
          <DisclosureChevron className="shrink-0 group-open:rotate-180" />
        </summary>
        <div className="grid gap-4 pb-3 sm:grid-cols-2">
          <section className="min-w-0 rounded-lg bg-ctp-mantle/60 p-3">
            <h2 className="text-sm font-semibold">TCGplayer</h2>
            <dl className="mt-2 space-y-2 text-sm text-ctp-subtext1">
              {(["normal", "foil"] as const).map(finish => {
                const quote = price[finish];
                return <div key={finish}>
                  <dt className="text-xs capitalize">{finish}</dt>
                  <dd>{quote && !quote.communitySale && quote.market != null ? formatUsd(quote.market) : "Unavailable"}</dd>
                  {quote?.low != null && quote.high != null && <dd className="text-xs">{formatUsd(quote.low)}–{formatUsd(quote.high)}</dd>}
                </div>;
              })}
            </dl>
            {price.tcgplayerUrl && <a href={price.tcgplayerUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center text-xs font-semibold text-ctp-blue focus-visible:outline-2">View on TCGplayer ↗</a>}
          </section>
          <section className="min-w-0 rounded-lg bg-ctp-mantle/60 p-3">
            <h2 className="text-sm font-semibold">Merlin’s Marketplace</h2>
            <dl className="mt-2 space-y-2 text-sm text-ctp-subtext1">
              {(["normal", "foil"] as const).map(finish => {
                const quote = price.merlinMarketplace?.[finish];
                const legacy = price[finish];
                const amount = quote?.amount ?? (legacy?.communitySale ? legacy.market : null);
                return <div key={finish}>
                  <dt className="text-xs capitalize">{finish}</dt>
                  <dd>{amount == null ? "Unavailable" : formatUsd(amount)}</dd>
                  {quote?.kind === "average" && <dd className="text-xs">30-day average · {quote.count} {quote.count === 1 ? "sale" : "sales"}</dd>}
                  {quote?.kind === "lastSale" && <dd className="text-xs">Last sale · {quote.date}</dd>}
                  {!quote && legacy?.communitySale && <dd className="text-xs">Last sale · {legacy.communitySale.date}</dd>}
                </div>;
              })}
            </dl>
          </section>
        </div>
        {priceSeries && <div className="mt-3 max-w-md rounded-lg bg-ctp-mantle/60 p-3"><p className="text-xs text-ctp-subtext0">{priceSeries.label} price, last {priceSeries.dated.length} weeks</p><HistoryChart points={priceSeries.dated} label={`${priceSeries.label} price`} formatValue={formatUsd} compact /><div className="mt-1 flex justify-between text-[10px] text-ctp-subtext0"><span>{new Date(priceSeries.dated[0].date).toLocaleDateString()}</span><span>{new Date(priceSeries.dated.at(-1)!.date).toLocaleDateString()}</span></div></div>}
      </details>}
    </div>
  </div></Panel>;
}
