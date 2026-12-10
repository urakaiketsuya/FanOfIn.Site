import ChampionMessage from '../../components/ChampionMessage';
import { useBrowseComparisonSelection } from './BrowseComparison';
import { useState, type ReactNode } from 'react';
import { deckSearchChampion, filterValue } from '@gatcg/shared';
import DeckSearchFilters from '../../components/deck-search/DeckSearchFilters';
import type { ActiveDeckFilter } from '../../components/deck-search/ActiveDeckFilters';
import Button from '../../components/ui/Button';
import DialogSheet from '../../components/ui/DialogSheet';
import type { DeckContentFilterState } from './deckContentFilters';

interface BrowsePrompt {
  count: number;
  champion?: string | null;
  unit?: "deck" | "build";
  removeDates?: () => void;
  openShared?: () => void;
}

const facets = { classes: 'class', types: 'type', subtypes: 'subtype', elements: 'element', sets: 'set' } as const;
export default function BrowseDeckFilters({ filters, setFilters, items, onClear, resultLabel, prompt, children }: {
  filters: DeckContentFilterState;
  setFilters: (update: (previous: DeckContentFilterState) => DeckContentFilterState) => void;
  items: ActiveDeckFilter[]; onClear: () => void; resultLabel: string; prompt?: BrowsePrompt; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const comparison = useBrowseComparisonSelection();
  const contentItems: ActiveDeckFilter[] = (Object.keys(facets) as Array<keyof typeof facets>).flatMap(key => [...filters[key]].map(value => ({
    key: `${key}:${value}`, label: `${value.startsWith('-') ? 'Exclude' : 'Include'} ${facets[key]}: ${filterValue(value)}`,
    remove: () => setFilters(previous => ({ ...previous, [key]: new Set([...previous[key]].filter(item => item !== value)) })),
  })));
  if (filters.speed !== 'any') contentItems.push({ key: 'speed', label: `Speed: ${filters.speed}`, remove: () => setFilters(previous => ({ ...previous, speed: 'any' })) });
  const count = items.filter(item => item.key !== 'q' && item.key !== 'query').length + contentItems.length;
  const filtersActive = items.length > 0 || contentItems.length > 0 || filters.cards.length > 0;
  const champion = deckSearchChampion(prompt?.champion);
  const unit = prompt?.unit ?? "deck";
  const selectionReady = comparison && comparison.decks.length >= 2;
  return <>
    <DeckSearchFilters allowExclude cards={filters.cards} onCardsChange={cards => setFilters(previous => ({ ...previous, cards }))} activeFilters={[...items, ...contentItems]} onClearAll={onClear} controls={<Button aria-haspopup="dialog" onClick={event => { event.currentTarget.focus(); setOpen(true); }}>Filters{count > 0 ? ` (${count})` : ''}</Button>} />
    {prompt && filtersActive && <ChampionMessage speaker="Zander" className="mb-3 mt-4" action={prompt.count > 0
      ? selectionReady ? { label: "Compare selected decks", onClick: () => void comparison.compare(), disabled: comparison.busy } : undefined
      : prompt.removeDates ? { label: "Remove date filter", onClick: prompt.removeDates }
      : prompt.openShared ? { label: "View matching shared decks", onClick: prompt.openShared }
      : { label: "Edit filters", onClick: () => setOpen(true) }}>
      {prompt.count > 0 ? <>
        {prompt.count.toLocaleString()} {unit}{prompt.count === 1 ? " matches" : "s match"} these filters.
        {champion === deckSearchChampion("Lu Bu") && " A Lu Bu build pairs Lu Bu, Indomitable Titan with a qualifying Diao Chan champion."}
        {champion === deckSearchChampion("Triskit") && " A Triskit build includes Triskit, Guidance Angel in the Main deck."}
      </> : <>No {unit}s match these filters.{prompt.removeDates ? " Removing the date filter brings back matches with your other filters still applied."
        : prompt.openShared ? " Shared decks have matches for the same filters." : ""}</>}
    </ChampionMessage>}
    {open && <DialogSheet title="Filter decks" onDismiss={() => setOpen(false)} footer={<Button variant="primary" onClick={() => setOpen(false)}>{resultLabel}</Button>}><div className="space-y-4 [&_button]:min-h-control [&_button]:min-w-control">{children}</div></DialogSheet>}
  </>;
}
