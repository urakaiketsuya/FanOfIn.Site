import type { ReactNode } from "react";
import { cardImagePath } from "../../lib/previewCards";
import type { DisplayDeckLine, DisplayDeckSection } from "../../lib/decklistArrangement";
import { cardWithPrinting, locationCardKey } from "@gatcg/shared";
import { Link } from "react-router-dom";
import type { Card, CardInclusionEntry, DeckCollectionLine } from "@gatcg/shared";
import CardHoverPreview from "../../components/CardHoverPreview";
import CardImage from "../../components/CardImage";
import { primaryAlternateFace } from "../../lib/cardFaces";
import ElementIcon from "../../components/ElementIcon";
import { VisualCardTile, type VisualFieldVisibility } from "../../components/VisualCardTile";
import DeckSection from "./DeckSection";
import { computeSectionPrice } from "../../lib/deckPrice";
import { formatUsd } from "../../lib/format";
import type { VisualCardSize } from "../../lib/decklistDisplayPrefs";
import type { PriceTrendEntry } from "../pricing/usePriceTrendByName";
import type { SimulatorCardEvidence } from "../deckbuilder/useSimulatorSuggestedBuild";

function CardWinRate({ value, visual = false }: { value: number | undefined; visual?: boolean }) {
  return <span className={visual ? "mt-1 flex flex-wrap items-center justify-between gap-x-1 text-[10px] text-ctp-subtext1" : "text-xs text-ctp-subtext1"}>
    <span>Adj. win rate: </span>
    <span className="tabular-nums text-ctp-text">{value === undefined ? "—" : `${(value * 100).toFixed(0)}%`}</span>
  </span>;
}

function Coverage({ ownership }: { ownership: DeckCollectionLine }) {
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ownership.missing ? "bg-ctp-yellow/15 text-ctp-yellow" : "bg-ctp-green/10 text-ctp-green"}`}>
    {ownership.missing ? `Missing ${ownership.missing}` : `${ownership.owned}/${ownership.required} covered`}
  </span>;
}

function LocationIssueLabel({ label }: { label: string | undefined }) {
  return label ? <p className="mt-1 text-xs text-ctp-yellow">{label}</p> : null;
}

export type DecklistSection = DisplayDeckSection;

/** Display allocations separately without changing the saved deck or section totals. */
function printingRows(lines: DisplayDeckLine[]) {
  return lines.flatMap(line => {
    const rows: DisplayDeckLine[] = (line.printings ?? []).map(printing => ({
      ...line, quantity: printing.quantity, printings: [printing],
    }));
    const unspecified = line.quantity - rows.reduce((sum, row) => sum + row.quantity, 0);
    if (unspecified > 0) rows.push({ ...line, quantity: unspecified, printings: undefined });
    return rows.map((row, index) => ({
      line: row,
      key: `${line.displayKey ?? line.card}:${row.printings?.[0]?.editionUuid ?? "unspecified"}`,
      showOwnership: index === 0,
    }));
  });
}

export function DetailedDeckSection({ title, lines, elementGroups, cardsByName, priceByName, showThumbnails, ownershipByName, locationIssues, winRateByName, onCardResults }: DecklistSection & { cardsByName: Map<string, Card>; priceByName: Map<string, number>; showThumbnails: boolean; ownershipByName?: Map<string, DeckCollectionLine>; locationIssues?: ReadonlyMap<string, string>; winRateByName?: Map<string, number>; onCardResults?: (name: string) => void }) {
  if (lines.length === 0) return null;
  const openResults = title === "Tokens" ? undefined : onCardResults;
  const total = lines.reduce((n, line) => n + line.quantity, 0);
  const price = computeSectionPrice(lines, priceByName);
  function renderLines(lines: DisplayDeckLine[]) {
    return <ul className="mt-1 space-y-1">{printingRows(lines).map(({ line, key, showOwnership }) => { const originalCard = cardsByName.get(line.card); const card = cardWithPrinting(originalCard, line.printings?.[0]?.editionUuid); const unitPrice = priceByName.get(line.card); const ownership = showOwnership ? ownershipByName?.get(line.card) : undefined; return <li key={key} className={`flex flex-wrap min-h-12 items-center gap-1.5 rounded-lg px-1.5 text-sm ${ownership?.missing ? "border border-ctp-yellow/35 bg-ctp-yellow/10" : ownership ? "border border-ctp-green/25" : ""}`}>
      <span className="w-6 shrink-0 text-right text-ctp-subtext0">{line.quantity}x</span>
      {showThumbnails && (cardImagePath(card) ? <CardImage image={cardImagePath(card)} alt={line.card} className="h-8 w-6 shrink-0 rounded object-cover object-top" /> : <div className="h-8 w-6 shrink-0 rounded bg-ctp-surface0" />)}
      {card && <ElementIcon element={card.element} size={14} />}
      {openResults ? <button type="button" aria-haspopup="dialog" onClick={() => openResults(line.card)} className="min-h-control text-left hover:text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">{line.card}</button> : card ? <CardHoverPreview image={cardImagePath(card)} backImage={primaryAlternateFace(card)?.edition.image} backAlt={primaryAlternateFace(card)?.name} alt={line.card}><Link to={`/cards/${card.slug}`} className="inline-flex min-h-control items-center text-ctp-text hover:text-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">{line.card}</Link></CardHoverPreview> : <span className="text-ctp-text">{line.card}</span>}
      {winRateByName && <CardWinRate value={winRateByName.get(line.card)} />}
      {line.location && <span className="text-xs text-ctp-subtext1">{line.location}</span>}
      {card?.types.includes("CHAMPION") && <span className="shrink-0 rounded-full border border-ctp-blue px-1.5 text-[10px] text-ctp-blue">Champion</span>}
      {ownership && <Coverage ownership={ownership} />}
      {showOwnership && <LocationIssueLabel label={locationIssues?.get(locationCardKey(line.card))} />}
      {unitPrice !== undefined && <span className={`${ownership?.missing ? "" : "ml-auto"} shrink-0 text-xs text-ctp-subtext0`}>{formatUsd(unitPrice * line.quantity)}</span>}
    </li>; })}</ul>;
  }
  return <DeckSection title={title} count={title === "Tokens" ? lines.length : total} price={price.total > 0 ? formatUsd(price.total) : undefined}>
    <DeckElementGroups groups={elementGroups} lines={lines} renderLines={renderLines} />
  </DeckSection>;
}

function DeckElementGroups({ groups, lines, renderLines }: {
  groups: DecklistSection["elementGroups"]; lines: DisplayDeckLine[]; renderLines: (lines: DisplayDeckLine[]) => ReactNode;
}) {
  if (!groups) return renderLines(lines);
  return <div className="space-y-3">{groups.map(group => <div key={group.title}>
    <h4 className="px-1.5 text-xs font-semibold text-ctp-subtext1">{group.title}</h4>
    {renderLines(group.lines)}
  </div>)}</div>;
}

// Size against the actual deck area, including narrow embedded previews on wide screens.
// auto-fill keeps small sections from stretching their few cards across an entire row.
const CARD_SIZE_CLASSES: Record<VisualCardSize, string> = {
  rows: "grid-cols-1 gap-3",
  large: "grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-3",
  medium: "grid-cols-[repeat(auto-fill,minmax(min(100%,6.5rem),1fr))] gap-2",
  compact: "grid-cols-[repeat(auto-fill,minmax(min(100%,4.75rem),1fr))] gap-2",
};

export function CollectionDeckSections({ sections, cardSize, renderCard, ownership, locationIssues }: {
  sections: DecklistSection[];
  cardSize: VisualCardSize;
  renderCard: (name: string) => ReactNode;
  ownership: ReadonlyMap<string, DeckCollectionLine>;
  locationIssues?: ReadonlyMap<string, string>;
}) {
  // Reserve room for two 48px controls plus the tile padding in denser grids.
  const grid = cardSize === "large" || cardSize === "rows"
    ? `${CARD_SIZE_CLASSES.large} max-sm:grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))]`
    : "grid-cols-[repeat(auto-fill,minmax(min(100%,8rem),1fr))] gap-2";
  return <div className="space-y-6">{sections.map(({ title, lines }) => {
    const cards = lines.filter(line => ownership.has(line.card));
    if (!cards.length) return null;
    return <DeckSection key={title} title={title} count={cards.reduce((sum, line) => sum + line.quantity, 0)}>
      <ul aria-label={`${title} collection cards`} className={`mt-2 grid ${grid}`}>
        {[...new Set(cards.map(line => line.card))].map(name => (
          <li key={name} className="min-w-0">
            {renderCard(name)}
            <LocationIssueLabel label={locationIssues?.get(locationCardKey(name))} />
          </li>
        ))}
      </ul>
    </DeckSection>;
  })}</div>;
}

export function VisualDeckSections({ sections, cardsByName, cardSize, priceByName, priceTrendByName, simulatorEvidenceByName, communityInclusionByName, fields, ownershipByName, locationIssues, winRateByName, onCardResults }: { sections: DecklistSection[]; cardsByName: Map<string, Card>; cardSize: VisualCardSize; priceByName: Map<string, number>; priceTrendByName: Map<string, PriceTrendEntry>; simulatorEvidenceByName: Map<string, SimulatorCardEvidence>; communityInclusionByName: Map<string, CardInclusionEntry> | undefined; fields: VisualFieldVisibility; ownershipByName?: Map<string, DeckCollectionLine>; locationIssues?: ReadonlyMap<string, string>; winRateByName?: Map<string, number>; onCardResults?: (name: string) => void }) {
  return <div className="space-y-6">{sections.map(({ title, lines, elementGroups }) => lines.length > 0 && <DeckSection key={title} title={title} count={title === "Tokens" ? lines.length : lines.reduce((sum, line) => sum + line.quantity, 0)} price={fields.price && computeSectionPrice(lines, priceByName).total > 0 ? formatUsd(computeSectionPrice(lines, priceByName).total) : undefined}><DeckElementGroups groups={cardSize === "rows" ? elementGroups : undefined} lines={lines} renderLines={groupLines => <div className={`mt-2 grid ${CARD_SIZE_CLASSES[cardSize]}`}>{printingRows(groupLines).map(({ line, key, showOwnership }) => { const ownership = showOwnership ? ownershipByName?.get(line.card) : undefined; return <div key={key} className={ownership?.missing ? "rounded-xl border-2 border-ctp-yellow bg-ctp-yellow/10 p-1" : ownership ? "rounded-xl border border-ctp-green/30 p-1" : ""}><VisualCardTile onCardResults={onCardResults && title !== "Tokens" ? () => onCardResults(line.card) : undefined} layout={cardSize === "rows" ? "row" : "tile"} line={line} card={cardWithPrinting(cardsByName.get(line.card), line.printings?.[0]?.editionUuid)} unitPrice={priceByName.get(line.card)} priceTrend={priceTrendByName.get(line.card)} communityEntry={communityInclusionByName?.get(line.card)} simulatorEvidence={simulatorEvidenceByName.get(line.card)} fields={fields} footer={<>{showOwnership && <LocationIssueLabel label={locationIssues?.get(locationCardKey(line.card))} />}{winRateByName && <CardWinRate value={winRateByName.get(line.card)} visual />}{cardSize === "rows" && line.location && <p className="mt-1 text-xs text-ctp-subtext1">{line.location}</p>}{ownership && <p className="mt-1"><Coverage ownership={ownership} /></p>}</>} />{cardSize !== "rows" && (!onCardResults || title === "Tokens") && <p className="mt-1 break-words text-xs text-ctp-text">{line.quantity}× {line.card}</p>}{cardSize !== "rows" && line.location && <p className="mt-1 text-xs text-ctp-subtext1">{line.location}</p>}</div>; })}</div>} /></DeckSection>)}</div>;
}
