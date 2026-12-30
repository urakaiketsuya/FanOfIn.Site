import type { Card, CardImpactEntry, TopCardsBySection } from "@gatcg/shared";
import { Link } from "react-router-dom";
import CardImpactTable from "../../components/CardImpactTable";
import CardSearchPicker from "../../components/CardSearchPicker";
import TopCardsSections from "../../components/TopCardsSections";
import { InlineState } from "../../components/ui/ContentState";
import Section from "../../components/ui/Section";
import CardComparisonTable from "../compare/CardComparisonTable";
import CardTabSkeleton from "./CardTabSkeleton";

export function CardPlayedWithPanel({ cardName, compact = false, deckCount, topCards, cardImages }: { cardName: string; compact?: boolean; deckCount?: number; topCards: TopCardsBySection; cardImages: Map<string, Card> }) {
  if (deckCount === undefined) return <CardTabSkeleton label="Loading commonly paired cards" />;
  const hasCards = topCards.main.length > 0 || topCards.material.length > 0 || topCards.sideboard.length > 0;
  return <Section className="mt-5" heading="compact" title="Often played together" actions={!compact && <span className="text-xs text-ctp-subtext0">{deckCount} decks</span>}>
    {hasCards ? <TopCardsSections topCards={topCards} cardImages={cardImages} layout="grid" initialVisible={compact ? 4 : 6} population={compact ? deckCount : undefined} /> : <InlineState className="mt-4 text-sm">Not enough decks running {cardName} to show common pairings yet.</InlineState>}
  </Section>;
}

export function CardSynergyPanel({ cards, totalDecks, cardImages, loading = false }: { cards: CardImpactEntry[]; totalDecks: number; cardImages: Map<string, Card>; loading?: boolean }) {
  if (loading) return <CardTabSkeleton label="Loading win-rate synergy" />;
  return <Section className="mt-4" heading="compact" title="Champion-adjusted synergy" actions={<span className="text-xs text-ctp-subtext0">{totalDecks.toLocaleString()} decks</span>}>
    {cards.length > 0 ? <CardImpactTable cards={cards} cardImages={cardImages} withLabel="Win rate (with)" withoutLabel="Win rate (without)" /> : <InlineState className="mt-4 text-sm">No recorded synergy results.</InlineState>}
  </Section>;
}

export function CardComparePanel({ options, input, selected, onInputChange, onAdd, onRemove }: { options: string[]; input: string; selected: string[]; onInputChange: (value: string) => void; onAdd: (name: string) => void; onRemove: (name: string) => void }) {
  return <Section className="mt-4" heading="compact" title="Compare with other cards">
    <CardSearchPicker className="mt-2 max-w-sm" options={options.filter((name) => !selected.includes(name))} value={input} onChange={onInputChange} onSelect={onAdd} placeholder="Search for a card to compare…" ariaLabel="Search for a card to compare" />
    {selected.length > 0 && <div className="mt-3"><CardComparisonTable names={selected} onRemove={onRemove} /></div>}
    {selected.length > 1 && <Link to={`/compare?type=cards&cards=${encodeURIComponent(selected.join(","))}`} className="mt-2 inline-block text-xs text-ctp-blue hover:underline">Open in full Compare tool &rarr;</Link>}
  </Section>;
}
