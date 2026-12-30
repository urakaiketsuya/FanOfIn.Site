import { Link } from 'react-router-dom';
import type { BudgetDeckEntry, BudgetRecommendation, Card } from '@gatcg/shared';
import DeckPreviewCard, { deckPreviewActionClass } from '../../components/DeckPreviewCard';
import Button from '../../components/ui/Button';
import { formatUsd } from '../../lib/format';
import { tournamentDeckPath } from './tournamentDeck';

export default function BudgetDeckCard({ result, cards, budget, onSave, saving, savedId, error }: {
  result: BudgetRecommendation; budget: number; cards: Map<string, Card>;
  onSave: (entry: BudgetDeckEntry) => void; saving: boolean; savedId?: string; error?: string;
}) {
  const { entry } = result;
  const remaining = Math.round((budget - result.total) * 100) / 100;
  return <DeckPreviewCard presentation="cover" cardsByName={cards}
    view={{ to: tournamentDeckPath(entry.decklist, entry.deckId) }}
    model={{
      id: entry.deckId,
      title: entry.championName,
      eventRecord: { wins: entry.wins, losses: entry.losses, ties: entry.ties },
      championName: entry.championName,
      decklist: entry.decklist,
      source: { kind: 'event', label: entry.eventName },
      metadata: <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="tabular-nums">
            <p className="text-xl font-semibold text-ctp-text"><span className="sr-only">Estimated total </span>{formatUsd(result.total)}</p>
            <p className="text-xs text-ctp-green">{remaining ? `${formatUsd(remaining)} under budget` : 'At budget'}</p>
          </div>
          {savedId ? <Link className={`${deckPreviewActionClass} text-ctp-blue`} to={`/decks/${savedId}`}>Open saved copy</Link>
            : <Button variant="ghost" disabled={saving} onClick={() => onSave(entry)}>{saving ? 'Saving…' : error ? 'Retry save' : 'Save a copy'}</Button>}
        </div>
        {error && <p role="alert" className="text-sm text-ctp-red">{error} <Link className={`${deckPreviewActionClass} text-ctp-blue`} to="/account">Account</Link></p>}
      </>,
    }} />;
}
